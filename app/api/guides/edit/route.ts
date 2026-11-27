import { NextRequest, NextResponse } from "next/server";
import { HumanMessage, SystemMessage } from "@langchain/core/messages";
import { getUid } from "@/lib/materials";
import { createModel, modelName } from "@/lib/ollama";
import { buildContext } from "@/lib/agents";
import { GUIDE_EDIT_TEMPLATE, parseEditedGuide } from "@/lib/studygen";

/** Ollama fallback for editing a study guide with AI. Body: { title, content, instruction }. Returns { content, model }. */
export async function POST(req: NextRequest) {
  const uid = await getUid(req);
  if (!uid) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { title, content, instruction } = (await req.json()) as { title?: string; content?: string; instruction?: string };
  if (!content?.trim() || !instruction?.trim()) return NextResponse.json({ error: "Missing guide or instruction" }, { status: 400 });
  try {
    // The embedding lookup is slow on a cold Ollama; only do it when the instruction refers to the student's files.
    const context = /\b(notes?|files?|materials?|slides?|lectures?|pdfs?|documents?|textbook|syllabus|readings?|uploaded|from my)\b/i.test(instruction) ? await buildContext(uid, `${title ?? ""} ${instruction}`) : "";
    const model = createModel("guide", 0.3, { maxTokens: 8192, numCtx: 16384 });
    const out = await model.invoke([
      new SystemMessage(GUIDE_EDIT_TEMPLATE + context),
      new HumanMessage(`Guide title: ${title ?? ""}\n\nCURRENT GUIDE:\n${content}\n\nINSTRUCTION: ${instruction}`),
    ]);
    return NextResponse.json({ content: parseEditedGuide(String(out.content), content), model: modelName("guide") });
  } catch (e) {
    console.error("Guide edit failed:", e);
    return NextResponse.json({ error: "The local model couldn't edit the guide. Is Ollama running?" }, { status: 502 });
  }
}
