import { NextRequest, NextResponse } from "next/server";
import { removeIndex } from "@/lib/rag";
import { getUid, getMaterial, readMaterialFile, deleteMaterial, renameMaterial } from "@/lib/materials";

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const uid = await getUid(req);
  if (!uid) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  const m = await getMaterial(uid, id);
  if (!m) return NextResponse.json({ error: "Not found" }, { status: 404 });

  // ?meta=1 returns the metadata; otherwise stream the file inline (for the preview iframe)
  if (req.nextUrl.searchParams.has("meta")) return NextResponse.json({ material: m });
  const buf = await readMaterialFile(m);
  return new NextResponse(new Uint8Array(buf), {
    headers: {
      "Content-Type": m.type,
      "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(m.name)}`,
      "X-Content-Type-Options": "nosniff",
    },
  });
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const uid = await getUid(req);
  if (!uid) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  const deleted = await deleteMaterial(uid, id);
  if (deleted) await removeIndex(id);
  return deleted
    ? NextResponse.json({ ok: true })
    : NextResponse.json({ error: "Not found" }, { status: 404 });
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const uid = await getUid(req);
  if (!uid) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  const name = typeof body.name === "string" ? body.name.trim().slice(0, 200) : "";
  if (!name) return NextResponse.json({ error: "Name is required" }, { status: 400 });
  const m = await renameMaterial(uid, id, name);
  return m ? NextResponse.json({ material: m }) : NextResponse.json({ error: "Not found" }, { status: 404 });
}
