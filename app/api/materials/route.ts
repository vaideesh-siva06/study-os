import { NextRequest, NextResponse } from "next/server";
import { indexMaterial, removeIndexMany } from "@/lib/rag";
import { getUid, listMaterials, saveMaterial, deleteMaterials, MAX_BYTES } from "@/lib/materials";
import { storageErrorResponse } from "@/lib/storage";

export async function GET(req: NextRequest) {
  const uid = await getUid(req);
  if (!uid) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    return NextResponse.json({ materials: await listMaterials(uid) });
  } catch (e) {
    return (storageErrorResponse(e) as NextResponse | null) ?? Promise.reject(e);
  }
}

/** Deletes several of the signed-in user's files at once (e.g. a whole folder). Body: { ids: string[] }. */
export async function DELETE(req: NextRequest) {
  const uid = await getUid(req);
  if (!uid) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { ids } = (await req.json().catch(() => ({}))) as { ids?: unknown };
  if (!Array.isArray(ids) || !ids.length || ids.length > 1000 || !ids.every((i) => typeof i === "string")) return NextResponse.json({ error: "ids must be a list of file ids" }, { status: 400 });
  try {
    const deleted = await deleteMaterials(uid, ids as string[]);
    await removeIndexMany(deleted).catch((e) => console.error("Index cleanup failed after delete:", e)); // the files are gone either way
    return NextResponse.json({ deleted });
  } catch (e) {
    return (storageErrorResponse(e) as NextResponse | null) ?? NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const uid = await getUid(req);
  if (!uid) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const form = await req.formData();
  const files = form.getAll("files").filter((f): f is File => f instanceof File && f.size > 0);
  // Folder path for each file, in the same order (display only; never used as a file system path).
  const folders = form.getAll("folders").map((f) => String(f).replace(/[\u0000-\u001f]/g, "").slice(0, 200));
  if (!files.length) return NextResponse.json({ error: "No file provided" }, { status: 400 });

  // Oversized files are skipped (and reported) instead of failing the whole folder.
  const materials = [];
  const skipped: string[] = [];
  for (const [i, f] of files.entries()) {
    if (f.size > MAX_BYTES) {
      skipped.push(f.name);
      continue;
    }
    try {
      materials.push(await saveMaterial(uid, f, indexMaterial, folders[i] || undefined));
    } catch (e) {
      return (storageErrorResponse(e) as NextResponse | null) ?? Promise.reject(e);
    }
  }
  return NextResponse.json({ materials, skipped }, { status: 201 });
}
