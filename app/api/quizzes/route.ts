import { NextRequest, NextResponse } from "next/server";
import { getUid } from "@/lib/materials";
import { buildContext, FLASHCARD_CONTEXT_CHUNKS, runQuizAgent } from "@/lib/agents";

export async function POST(req: NextRequest) {
  const uid = await getUid(req);
  if (!uid) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { prompt } = (await req.json()) as { prompt?: string };
  if (!prompt?.trim()) return NextResponse.json({ error: "Prompt is required" }, { status: 400 });

  try {
    const quiz = await runQuizAgent(prompt.trim(), await buildContext(uid, prompt, FLASHCARD_CONTEXT_CHUNKS));
    return NextResponse.json({ quiz });
  } catch (e) {
    console.error("Quiz agent error:", e);
    return NextResponse.json({ error: "Couldn't generate a quiz. Is Ollama running?" }, { status: 502 });
  }
}
