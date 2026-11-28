import path from "path";
import { randomUUID } from "crypto";
import type { NextRequest } from "next/server";
import { verifyAuthToken } from "@/lib/jwt";
import { store, storageConfigured } from "@/lib/storage";

/** Files + a JSON index (index.json) live in lib/storage.ts's store (Supabase Storage). */
const INDEX = "index.json";

export interface Material {
  id: string;
  ownerId: string;
  name: string; // original file name
  size: number; // bytes
  type: string; // MIME type
  addedAt: string; // ISO date
  storedAs: string; // file name on disk
  folder?: string; // folder path it was uploaded in (e.g. "Unit 3/Slides"), if any
  chunks?: number; // RAG chunks indexed (0 = not searchable by the tutor)
}

export const MAX_BYTES = 25 * 1024 * 1024;

export async function getUid(req: NextRequest): Promise<string | null> {
  const token = req.cookies.get("auth_token")?.value;
  const user = token ? await verifyAuthToken(token) : null;
  return user?.uid ?? null;
}

async function readIndex(): Promise<Material[]> {
  const raw = await store.get(INDEX); // a missing index is a fresh install; real storage errors propagate instead of looking like "no files"
  return raw ? JSON.parse(raw.toString("utf8")) : [];
}

async function writeIndex(items: Material[]) {
  await store.put(INDEX, JSON.stringify(items, null, 2), "application/json");
}

export async function listMaterials(ownerId: string) {
  const all = await readIndex();
  return all.filter((m) => m.ownerId === ownerId).sort((a, b) => b.addedAt.localeCompare(a.addedAt));
}

export async function getMaterial(ownerId: string, id: string) {
  return (await readIndex()).find((m) => m.id === id && m.ownerId === ownerId) ?? null;
}

export async function saveMaterial(ownerId: string, file: File, index?: (m: Material, buf: Buffer) => Promise<number>, folder?: string): Promise<Material> {
  const id = randomUUID();
  const ext = path.extname(file.name).slice(0, 10).replace(/[^.\w]/g, "");
  const storedAs = `${id}${ext}`;
  const buf = Buffer.from(await file.arrayBuffer());
  await store.put(storedAs, buf, file.type || "application/octet-stream");
  const material: Material = {
    id,
    ownerId,
    name: file.name,
    size: file.size,
    type: file.type || "application/octet-stream",
    addedAt: new Date().toISOString(),
    storedAs,
    ...(folder ? { folder } : {}),
  };
  // Build the RAG index; a failure (e.g. Ollama down) must not lose the upload itself.
  try {
    material.chunks = index ? await index(material, buf) : 0;
  } catch (e) {
    console.error("Indexing failed for", file.name, e);
    material.chunks = 0;
  }
  await writeIndex([...(await readIndex()), material]);
  return material;
}

export async function renameMaterial(ownerId: string, id: string, name: string) {
  const all = await readIndex();
  const m = all.find((x) => x.id === id && x.ownerId === ownerId);
  if (!m) return null;
  m.name = name;
  await writeIndex(all);
  return m;
}

/** Records how many search chunks a material has (0 = the tutor can't search it). */
export async function setMaterialChunks(ownerId: string, id: string, chunks: number) {
  const all = await readIndex();
  const m = all.find((x) => x.id === id && x.ownerId === ownerId);
  if (!m) return;
  m.chunks = chunks;
  await writeIndex(all);
}

export async function readMaterialFile(m: Material) {
  const buf = await store.get(m.storedAs);
  if (!buf) throw new Error("File missing from storage");
  return buf;
}

export async function deleteMaterial(ownerId: string, id: string) {
  const all = await readIndex();
  const m = all.find((x) => x.id === id && x.ownerId === ownerId);
  if (!m) return false;
  await store.del(m.storedAs);
  await writeIndex(all.filter((x) => x.id !== id));
  return true;
}

/** Deletes several of a user's files at once (one index write). Returns the ids that were deleted. */
export async function deleteMaterials(ownerId: string, ids: string[]) {
  const all = await readIndex();
  const wanted = new Set(ids);
  const mine = all.filter((x) => x.ownerId === ownerId && wanted.has(x.id));
  if (!mine.length) return [];
  await Promise.all(mine.map((m) => store.del(m.storedAs)));
  const gone = new Set(mine.map((m) => m.id));
  await writeIndex(all.filter((x) => !gone.has(x.id)));
  return [...gone];
}

/** Remove every uploaded file (and index entry) owned by a user. Returns the removed material ids. */
export async function deleteAllMaterials(ownerId: string) {
  if (!storageConfigured) return []; // nothing can be stored, so there is nothing to delete
  const all = await readIndex();
  const mine = all.filter((x) => x.ownerId === ownerId);
  await Promise.all(mine.map((m) => store.del(m.storedAs)));
  if (mine.length) await writeIndex(all.filter((x) => x.ownerId !== ownerId));
  return mine.map((m) => m.id);
}
