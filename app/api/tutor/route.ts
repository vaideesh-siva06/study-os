import { NextRequest, NextResponse } from "next/server";
import { getUid } from "@/lib/materials";
import { buildContext, FLASHCARD_CONTEXT_CHUNKS, GUIDE_CONTEXT_CHUNKS, formatGuide, formatQuiz, formatSet, orchestrate, runFlashcardAgent, runGuideAgent, runQuizAgent, streamGeneralAgent, type Msg } from "@/lib/agents";

const text = (body: string | ReadableStream, agent: string) =>
  new Response(body, { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", "X-Agent": agent } });

export async function POST(req: NextRequest) {
  const uid = await getUid(req);
  if (!uid) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { messages } = (await req.json()) as { messages?: Msg[] };
  if (!Array.isArray(messages) || !messages.length) {
    return NextResponse.json({ error: "No messages provided" }, { status: 400 });
  }

  try {
    const question = [...messages].reverse().find((m) => m.role === "user")?.text ?? "";
    // 1. The orchestrator picks a specialist agent. 2. RAG context is fetched. 3. The agent answers.
    const route = await orchestrate(messages);

    if (route === "flashcards") {
      try {
        const set = await runFlashcardAgent(question, await buildContext(uid, question, FLASHCARD_CONTEXT_CHUNKS));
        // JSON (not a text stream) so the browser can save the set to Firestore.
        return NextResponse.json({ type: "flashcards", text: formatSet(set), set });
      } catch (e) {
        console.error("Flashcard agent failed, falling back to general agent:", e);
      }
    }

    if (route === "quiz") {
      try {
        const quiz = await runQuizAgent(question, await buildContext(uid, question, FLASHCARD_CONTEXT_CHUNKS));
        return NextResponse.json({ type: "quiz", text: formatQuiz(quiz), quiz });
      } catch (e) {
        console.error("Quiz agent failed, falling back to general agent:", e);
      }
    }

    if (route === "guide") {
      try {
        const guide = await runGuideAgent(question, await buildContext(uid, question, GUIDE_CONTEXT_CHUNKS));
        return NextResponse.json({ type: "guide", text: formatGuide(guide), guide });
      } catch (e) {
        console.error("Guide agent failed, falling back to general agent:", e);
      }
    }

    const stream = await streamGeneralAgent(messages, await buildContext(uid, question), req.signal);
    const encoder = new TextEncoder();
    return text(
      new ReadableStream({
        async start(controller) {
          try {
            for await (const chunk of stream) {
              const t = typeof chunk.content === "string" ? chunk.content : "";
              if (t) controller.enqueue(encoder.encode(t));
            }
            controller.close();
          } catch (e) {
            controller.error(e);
          }
        },
      }),
      "general",
    );
  } catch (e) {
    console.error("Tutor error:", e);
    return NextResponse.json({ error: "The tutor model is unavailable. Is Ollama running?" }, { status: 502 });
  }
}
