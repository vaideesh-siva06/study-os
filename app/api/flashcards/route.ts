import { NextRequest, NextResponse } from "next/server";
import { getUid, listMaterials } from "@/lib/materials";
import { buildContext, FLASHCARD_CONTEXT_CHUNKS, runFlashcardAgent } from "@/lib/agents";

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
    const context = await buildContext(uid, prompt, FLASHCARD_CONTEXT_CHUNKS, scope, 0);
    // Files were chosen but nothing could be read from them: say so instead of inventing cards.
    if (scope && !context) {
      return NextResponse.json({ error: "Couldn't read any text from the selected files (only PDF, .txt and .md files are searchable)." }, { status: 422 });
    }
    const set = await runFlashcardAgent(prompt.trim(), context);
    return NextResponse.json({ set });
  } catch (e) {
    console.error("Flashcard agent error:", e);
    return NextResponse.json({ error: "Couldn't generate flashcards. Is Ollama running?" }, { status: 502 });
  }
}
