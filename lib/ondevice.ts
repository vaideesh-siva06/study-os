import { getAI, getGenerativeModel, InferenceMode, type Content, type GenerativeModel } from "firebase/ai";
import { app } from "@/lib/firebase";
import { NEEDS_WEB } from "@/lib/freshness";

/**
 * Gemini Nano (Chrome's built-in model) through Firebase AI Logic's hybrid SDK, used as the PRIMARY model for plain chat.
 * It is ONLY_ON_DEVICE: if the browser can't run it, the caller falls back to the Ollama-backed /api/tutor route.
 * Nano can't search the student's materials, read images, or make flashcards/quizzes/guides/videos, so those never go here.
 */
type Msg = { role: "user" | "ai"; text: string; images?: string[] };

let model: GenerativeModel | null = null;
let state: "idle" | "loading" | "ready" | "unavailable" = "idle";

/** Messages that need something only the server has: materials, generated study artifacts, the web, or the Ollama specialist tutors. */
const NEEDS_SERVER =
  /\b(flash\s?cards?|study cards?|quiz|practice (test|exam)|multiple[- ]choice|study guide|cheat sheet|summar(y|ize|ise)|outline|videos?|animat\w*|clips?)\b|\b(my|the|uploaded|attached)\s+(notes?|files?|materials?|slides?|lectures?|pdfs?|documents?|textbook|syllabus|readings?)\b|\b(search|google|look\s?up|browse|online|on the web|latest|news|today|yesterday|tonight|right now|this (week|month|year)|price of|weather|scores?|202[5-9]|last (game|match|night|season|week)|(most )?recent(ly)?|currently|current (champion|president|ceo|record|standings?)|who (won|is winning)|standings|this season|new(est)? (release|version))\b/i;

const SYSTEM =
  "You are StudyOS, a friendly, concise AI tutor helping a college student study. Explain clearly, use examples, and ask a short follow-up question when helpful. " +
  "Format replies in Markdown and put all code in fenced code blocks with a language tag.";

/** Starts loading the on-device model. Must run from a user gesture (a download may be needed); safe to call repeatedly. */
export function warmUpOnDevice() {
  if (typeof window === "undefined" || state !== "idle") return;
  state = "loading";
  try {
    model = getGenerativeModel(getAI(app), { mode: InferenceMode.ONLY_ON_DEVICE });
    // Diagnostics: is Chrome's Prompt API there, and is the model downloaded?
    const LM = (globalThis as unknown as { LanguageModel?: { availability: () => Promise<string> } }).LanguageModel;
    if (!LM) console.warn("[nano] Chrome's Prompt API (window.LanguageModel) is missing. Use desktop Chrome and enable chrome://flags/#prompt-api-for-gemini-nano.");
    else LM.availability().then((a) => console.info(`[nano] LanguageModel.availability() = ${a}`), (e) => console.warn("[nano] availability() failed:", e));
    model.initializeDeviceModel((p) => console.info(`[nano] downloading model: ${Math.round(p * 100)}%`)).then(
      () => { state = "ready"; console.info("[nano] on-device model ready"); },
      (e) => { state = "unavailable"; console.warn("[nano] on-device model unavailable:", e); },
    );
  } catch {
    state = "unavailable";
  }
}

/**
 * Answers a plain chat message with Gemini Nano and returns a Response in the same NDJSON event format as /api/tutor,
 * or null when Nano shouldn't or couldn't answer (not ready, unsupported, needs the server, or it failed before any text).
 */
export async function tryOnDevice(history: Msg[], voice: boolean, signal: AbortSignal): Promise<Response | null> {
  warmUpOnDevice();
  const last = history[history.length - 1];
  const skip = (why: string) => { console.info(`[nano] skipped, using Ollama: ${why}`); return null; };
  if (state !== "ready" || !model) return skip(`on-device model not ready (state=${state})`);
  if (voice || !last?.text.trim()) return skip("voice mode or empty message");
  if (history.some((m) => m.images?.length)) return skip("conversation has images");
  if (NEEDS_SERVER.test(last.text) || NEEDS_WEB.test(last.text)) return skip("message needs materials, a study artifact, or the web");
  console.info("[nano] answering on-device with Gemini Nano");

  try {
    const recent = history.slice(-7); // Nano has a small context window
    const contents: Content[] = recent.map((m, i) => ({
      role: m.role === "user" ? ("user" as const) : ("model" as const),
      parts: [{ type: "text" as const, text: i === 0 && m.role === "user" ? `${SYSTEM}\n\n${m.text}` : m.text }],
    }));
    if (contents[0].role !== "user") contents.unshift({ role: "user" as const, parts: [{ type: "text" as const, text: SYSTEM }] });
    const { stream } = await model.generateContentStream({ contents }, { signal });
    const it = stream[Symbol.asyncIterator]();
    const first = await it.next(); // if this throws, nothing was shown yet, so the caller can fall back to Ollama

    const enc = new TextEncoder();
    const line = (o: object) => enc.encode(JSON.stringify(o) + "\n");
    const body = new ReadableStream<Uint8Array>({
      async start(c) {
        try {
          c.enqueue(line({ type: "model", name: "Gemini Nano (on-device)" }));
          c.enqueue(line({ type: "status", text: "Answering on your device with Gemini Nano" }));
          let r = first;
          while (!r.done) {
            const t = r.value.text();
            if (t) c.enqueue(line({ type: "delta", text: t }));
            r = await it.next();
          }
        } catch (e) {
          if (!signal.aborted) c.enqueue(line({ type: "error", error: (e as Error).message || "On-device model failed" }));
        }
        c.close();
      },
    });
    return new Response(body, { headers: { "Content-Type": "application/x-ndjson" } });
  } catch (e) {
    if (signal.aborted) throw e;
    console.warn("Gemini Nano unavailable, falling back to Ollama:", e);
    return null;
  }
}
