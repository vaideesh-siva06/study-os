import { NextRequest, NextResponse } from "next/server";
import { reindexMaterials } from "@/lib/rag";
import { getUid, listMaterials, readMaterialFile, setMaterialChunks } from "@/lib/materials";
import { storageErrorResponse } from "@/lib/storage";

/**
 * Builds the search index for the signed-in user's materials (all of them, or only { ids: [...] }), then updates each file's "searchable" status.
 * Needed for files whose indexing failed at upload time, or after changing the embedding setup. Safe to run repeatedly.
 */
export async function POST(req: NextRequest) {
  const uid = await getUid(req);
  if (!uid) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { ids } = (await req.json().catch(() => ({}))) as { ids?: string[] };
  try {
    const mine = (await listMaterials(uid)).filter((m) => !Array.isArray(ids) || ids.includes(m.id));
    const result = await reindexMaterials(mine, readMaterialFile);
    for (const d of result.done) await setMaterialChunks(uid, d.id, d.chunks);
    return NextResponse.json(result);
  } catch (e) {
    return (storageErrorResponse(e) as NextResponse | null) ?? NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
