import { NextRequest, NextResponse } from "next/server";
import { indexMaterial } from "@/lib/rag";
import { getUid, listMaterials, saveMaterial, MAX_BYTES } from "@/lib/materials";

export async function GET(req: NextRequest) {
  const uid = await getUid(req);
  if (!uid) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  return NextResponse.json({ materials: await listMaterials(uid) });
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
    materials.push(await saveMaterial(uid, f, indexMaterial, folders[i] || undefined));
  }
  return NextResponse.json({ materials, skipped }, { status: 201 });
}
