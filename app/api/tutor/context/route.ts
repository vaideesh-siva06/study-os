import { NextRequest, NextResponse } from "next/server";
import { getUid } from "@/lib/materials";
import { buildContext, sourcesFromContext, FLASHCARD_CONTEXT_CHUNKS, GUIDE_CONTEXT_CHUNKS } from "@/lib/agents";

/** Retrieves excerpts from the student's uploaded materials so the browser can hand them to cloud Gemini. Body: { question, kind? } (kind widens retrieval for flashcards / quiz / guide) */
export async function POST(req: NextRequest) {
  const uid = await getUid(req);
  if (!uid) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { question, kind } = (await req.json()) as { question?: string; kind?: "flashcards" | "quiz" | "guide" };
  if (!question?.trim()) return NextResponse.json({ error: "No question" }, { status: 400 });
  const context = await buildContext(uid, question, kind === "guide" ? GUIDE_CONTEXT_CHUNKS : kind ? FLASHCARD_CONTEXT_CHUNKS : undefined);
  return NextResponse.json({ context, sources: sourcesFromContext(context) });
}
