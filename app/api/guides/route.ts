import { NextRequest, NextResponse } from "next/server";
import { getUid, listMaterials } from "@/lib/materials";
import { buildContext, GUIDE_CONTEXT_CHUNKS, runGuideAgent } from "@/lib/agents";

export async function POST(req: NextRequest) {
  const uid = await getUid(req);
  if (!uid) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { prompt, materialIds } = (await req.json()) as { prompt?: string; materialIds?: string[] };
  if (!prompt?.trim()) return NextResponse.json({ error: "Prompt is required" }, { status: 400 });

  // Optional: restrict the guide to the chosen files (only ids this user owns are honoured).
  let scope: string[] | undefined;
  if (Array.isArray(materialIds) && materialIds.length) {
    const mine = new Set((await listMaterials(uid)).map((m) => m.id));
    scope = materialIds.filter((id) => typeof id === "string" && mine.has(id));
    if (!scope.length) return NextResponse.json({ error: "The selected files no longer exist." }, { status: 400 });
  }

  try {
    const guide = await runGuideAgent(prompt.trim(), await buildContext(uid, prompt, GUIDE_CONTEXT_CHUNKS, scope, 0));
    return NextResponse.json({ guide });
  } catch (e) {
    console.error("Guide agent error:", e);
    return NextResponse.json({ error: "Couldn't generate a study guide. Is Ollama running?" }, { status: 502 });
  }
}
