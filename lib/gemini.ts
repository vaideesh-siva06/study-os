import { getAI, getGenerativeModel, GoogleAIBackend, InferenceMode, type Content, type Part, type Tool } from "firebase/ai";
import { app } from "@/lib/firebase";

/**
 * Cloud Gemini through Firebase AI Logic: the FIRST model tried for chat, including questions about images (Gemini is multimodal)
 * and time-sensitive questions (Google Search grounding). Returns null when it shouldn't or couldn't answer, and the caller then
 * falls through to Gemini Nano and finally the Ollama-backed /api/tutor route.
 * Anything that needs the student's materials or a generated study artifact (flashcards, quiz, guide, video) always goes to the server.
 * Models, tried in order (all work without billing): NEXT_PUBLIC_GEMINI_MODEL if set, then gemini-4-hydrogen, then gemini-3.8-flash.
 * Billing-required models (gemini-4-neon, gemini-4-carbon) can be chosen via NEXT_PUBLIC_GEMINI_MODEL.
 */
type Msg = { role: "user" | "ai"; text: string; images?: string[] };

const MODELS = [...new Set([process.env.NEXT_PUBLIC_GEMINI_MODEL, "gemini-4-hydrogen", "gemini-3.8-flash"].filter((m): m is string => Boolean(m)))];

/** Needs the student's materials or an artifact only the server can make. */
const SERVER_ONLY =
  /\b(flash\s?cards?|study cards?|quiz|practice (test|exam)|multiple[- ]choice|study guide|cheat sheet|summar(y|ize|ise)|outline|videos?|animat\w*|clips?)\b|\b(my|the|uploaded|attached)\s+(notes?|files?|materials?|slides?|lectures?|pdfs?|documents?|textbook|syllabus|readings?)\b/i;

/** Time-sensitive: let Gemini use Google Search grounding. */
const NEEDS_WEB =
  /\b(search|google|look\s?up|browse|online|on the web|latest|news|today|yesterday|tonight|right now|this (week|month|year|season)|price of|weather|scores?|202[5-9]|last (game|match|night|season|week)|(most )?recent(ly)?|currently|current (champion|president|ceo|record|standings?)|who (won|is winning)|standings|new(est)? (release|version))\b/i;

const SYSTEM =
  "You are StudyOS, a friendly, concise AI tutor helping a college student study. Explain clearly, use examples, and ask a short follow-up question when helpful. " +
  "Format replies in Markdown: **bold** for key terms, short lists for steps, and put all code in fenced code blocks with a language tag. Write math in LaTeX ($...$ inline, $$...$$ displayed). " +
  "For math and science, work carefully step by step and check the result. For essays and writing, give concrete suggestions instead of rewriting everything. " +
  "Structure replies for easy scanning: a one-line answer or summary first, then numbered steps (1. 2. 3.) with the step name in **bold**, each on its own line, then a short check or final answer in **bold**. " +
  "Put each worked calculation or equation on its own line, not buried in a sentence. Use $...$ only for real math or variables; write plain numbers and dollar amounts as normal text. Keep it short, with no filler. " +
  "If the student shares an image, read it carefully and say so if something is unreadable. " +
  "For recent events, use search results and say when information may be out of date.";

const VOICE = "\n\nThe student is talking by voice and your reply is read aloud. Answer in 1-3 short spoken sentences, with no Markdown, lists, symbols or citations.";

/** "data:image/png;base64,AAAA" -> inline data part. */
function imagePart(url: string): Part | null {
  const m = /^data:(image\/[a-z+]+);base64,(.+)$/i.exec(url);
  return m ? { type: "inlineData", inlineData: { mimeType: m[1], data: m[2] } } : null;
}

export async function tryGemini(history: Msg[], voice: boolean, signal: AbortSignal): Promise<Response | null> {
  const last = history[history.length - 1];
  if (!last || (!last.text.trim() && !last.images?.length)) return null;
  if (SERVER_ONLY.test(last.text)) return null;
  try {
    const recent = history.slice(-20);
    // Keep pixels for the 3 most recent image messages only; older ones become a text marker.
    let imageBudget = 3;
    const withImages = new Set<number>();
    for (let i = recent.length - 1; i >= 0 && imageBudget > 0; i--) if (recent[i].role === "user" && recent[i].images?.length) { withImages.add(i); imageBudget--; }
    const contents: Content[] = recent.map((m, i) => {
      const parts: Part[] = [];
      if (withImages.has(i)) for (const u of m.images ?? []) { const p = imagePart(u); if (p) parts.push(p); }
      const text = m.text + (m.images?.length && !withImages.has(i) ? "\n[an earlier image is no longer attached]" : "");
      if (text.trim() || !parts.length) parts.push({ type: "text", text: text.trim() || " " });
      return { role: m.role === "user" ? "user" : "model", parts };
    });
    while (contents.length && contents[0].role !== "user") contents.shift(); // Gemini requires the first turn to be the user's

    const web = !voice && NEEDS_WEB.test(last.text);
    const tools: Tool[] | undefined = web ? [{ googleSearch: {} }] : undefined;
    let GEMINI_MODEL = MODELS[0];
    let it!: AsyncIterator<{ text: () => string }>;
    let first!: IteratorResult<{ text: () => string }>;
    let lastError: unknown;
    for (const name of MODELS) {
      try {
        const model = getGenerativeModel(getAI(app, { backend: new GoogleAIBackend() }), { // Gemini Developer API backend
          mode: InferenceMode.ONLY_IN_CLOUD,
          inCloudParams: { model: name, systemInstruction: SYSTEM + (voice ? VOICE : ""), ...(tools ? { tools } : {}) },
        });
        const { stream } = await model.generateContentStream({ contents }, { signal });
        it = stream[Symbol.asyncIterator]();
        first = await it.next(); // if this throws (unknown model, quota, App Check, network), nothing was shown yet, so try the next model
        GEMINI_MODEL = name;
        lastError = undefined;
        break;
      } catch (e) {
        if (signal.aborted) throw e;
        console.warn(`Gemini model ${name} failed:`, e);
        lastError = e;
      }
    }
    if (lastError) throw lastError;

    const enc = new TextEncoder();
    const line = (o: object) => enc.encode(JSON.stringify(o) + "\n");
    const body = new ReadableStream<Uint8Array>({
      async start(c) {
        try {
          c.enqueue(line({ type: "model", name: `${GEMINI_MODEL} (Firebase AI Logic)` }));
          c.enqueue(line({ type: "status", text: web ? `Answering with ${GEMINI_MODEL} and Google Search` : `Answering with ${GEMINI_MODEL}` }));
          let r = first;
          while (!r.done) {
            const t = r.value.text();
            if (t) c.enqueue(line({ type: "delta", text: t }));
            r = await it.next();
          }
        } catch (e) {
          if (!signal.aborted) c.enqueue(line({ type: "error", error: (e as Error).message || "Gemini failed" }));
        }
        c.close();
      },
    });
    return new Response(body, { headers: { "Content-Type": "application/x-ndjson" } });
  } catch (e) {
    if (signal.aborted) throw e;
    console.warn("Cloud Gemini unavailable, falling back:", e);
    return null;
  }
}
