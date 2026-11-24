import { NextRequest, NextResponse } from "next/server";
import { getUid, listMaterials } from "@/lib/materials";
import { buildContext, FLASHCARD_CONTEXT_CHUNKS, runQuizAgent } from "@/lib/agents";

export async function POST(req: NextRequest) {
  const uid = await getUid(req);
  if (!uid) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { prompt, materialIds } = (await req.json()) as { prompt?: string; materialIds?: string[] };
  if (!prompt?.trim()) return NextResponse.json({ error: "Prompt is required" }, { status: 400 });

  // Optional: restrict to the chosen files (only ids this user owns are honoured).
  let scope: string[] | undefined;
  if (Array.isArray(materialIds) && materialIds.length) {
    const mine = new Set((await listMaterials(uid)).map((m) => m.id));
    scope = materialIds.filter((id) => typeof id === "string" && mine.has(id));
    if (!scope.length) return NextResponse.json({ error: "The selected files no longer exist." }, { status: 400 });
  }

  try {
    // No relevance cutoff: a quiz always gets the best-matching excerpts, even for a vague prompt.
    const context = await buildContext(uid, prompt, FLASHCARD_CONTEXT_CHUNKS, scope, 0);
    // Files were chosen but nothing could be read from them: say so instead of inventing questions.
    if (scope && !context) {
      return NextResponse.json({ error: "Couldn't read any text from the selected files (only PDF, .txt and .md files are searchable)." }, { status: 422 });
    }
    const quiz = await runQuizAgent(prompt.trim(), context);
    return NextResponse.json({ quiz });
  } catch (e) {
    console.error("Quiz agent error:", e);
    return NextResponse.json({ error: "Couldn't generate a quiz. Is Ollama running?" }, { status: 502 });
  }
}
