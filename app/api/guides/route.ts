import { NextRequest, NextResponse } from "next/server";
import { getUid } from "@/lib/materials";
import { buildContext, GUIDE_CONTEXT_CHUNKS, runGuideAgent } from "@/lib/agents";

export async function POST(req: NextRequest) {
  const uid = await getUid(req);
  if (!uid) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { prompt } = (await req.json()) as { prompt?: string };
  if (!prompt?.trim()) return NextResponse.json({ error: "Prompt is required" }, { status: 400 });

  try {
    const guide = await runGuideAgent(prompt.trim(), await buildContext(uid, prompt, GUIDE_CONTEXT_CHUNKS));
    return NextResponse.json({ guide });
  } catch (e) {
    console.error("Guide agent error:", e);
    return NextResponse.json({ error: "Couldn't generate a study guide. Is Ollama running?" }, { status: 502 });
  }
}
