import { promises as fs } from "fs";
import path from "path";
import { randomUUID } from "crypto";
import type { NextRequest } from "next/server";
import { verifyAuthToken } from "@/lib/jwt";

/** Local file storage: files + a JSON index live in <project>/storage/materials (gitignored). */
const DIR = path.join(process.cwd(), "storage", "materials");
const INDEX = path.join(DIR, "index.json");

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
  try {
    return JSON.parse(await fs.readFile(INDEX, "utf8"));
  } catch {
    return [];
  }
}

async function writeIndex(items: Material[]) {
  await fs.mkdir(DIR, { recursive: true });
  await fs.writeFile(INDEX, JSON.stringify(items, null, 2));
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
  await fs.mkdir(DIR, { recursive: true });
  const buf = Buffer.from(await file.arrayBuffer());
  await fs.writeFile(path.join(DIR, storedAs), buf);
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

export async function readMaterialFile(m: Material) {
  return fs.readFile(path.join(DIR, m.storedAs));
}

export async function deleteMaterial(ownerId: string, id: string) {
  const all = await readIndex();
  const m = all.find((x) => x.id === id && x.ownerId === ownerId);
  if (!m) return false;
  await fs.rm(path.join(DIR, m.storedAs), { force: true });
  await writeIndex(all.filter((x) => x.id !== id));
  return true;
}

/** Remove every uploaded file (and index entry) owned by a user. Returns the removed material ids. */
export async function deleteAllMaterials(ownerId: string) {
  const all = await readIndex();
  const mine = all.filter((x) => x.ownerId === ownerId);
  await Promise.all(mine.map((m) => fs.rm(path.join(DIR, m.storedAs), { force: true })));
  if (mine.length) await writeIndex(all.filter((x) => x.ownerId !== ownerId));
  return mine.map((m) => m.id);
}
