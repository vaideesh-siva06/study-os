import { getAI, getGenerativeModel, GoogleAIBackend, InferenceMode, type Content, type Part, type Tool } from "firebase/ai";
import { app } from "@/lib/firebase";
import { NEEDS_WEB } from "@/lib/freshness";
import { tryOnDevice } from "@/lib/ondevice";
import { GUIDE_EDIT_TEMPLATE, parseEditedGuide, FLASHCARD_JSON, FLASHCARD_TEMPLATE, GUIDE_TEMPLATE, QUIZ_DEFAULT_RANGE, QUIZ_JSON, QUIZ_TEMPLATE, formatGuide, formatQuiz, formatSet, parseFlashcards, parseGuide, parseQuiz, requestedQuestionCount, sourcesFromContext, studyKind, type StudyKind } from "@/lib/studygen";

/**
 * Cloud Gemini through Firebase AI Logic: the FIRST model tried for chat, including questions about images (Gemini is multimodal)
 * and time-sensitive questions (Google Search grounding). Returns null when it shouldn't or couldn't answer, and the caller then
 * falls through to Gemini Nano and finally the Ollama-backed /api/tutor route.
 * Flashcards, quizzes and study guides are also written by Gemini (from excerpts fetched via /api/tutor/context); if Gemini fails at any point,
 * the request is replayed against /api/tutor so the Ollama agents produce it. Videos always go to the server.
 * Models, tried in order (all work without billing): NEXT_PUBLIC_GEMINI_MODEL if set, then gemini-4-hydrogen, then gemini-3.8-flash, then gemini-3.5-flash-lite.
 * Billing-required models (gemini-4-neon, gemini-4-carbon) can be chosen via NEXT_PUBLIC_GEMINI_MODEL.
 */
type Msg = { role: "user" | "ai"; text: string; images?: string[] };

export const MODELS = [...new Set([process.env.NEXT_PUBLIC_GEMINI_MODEL, "gemini-4-hydrogen", "gemini-3.8-flash", "gemini-3.5-flash-lite"].filter((m): m is string => Boolean(m)))];

/** Generated study items (saved to the student's pages or rendered to video) only the server can make. */
const SERVER_ONLY = /\b(flash\s?cards?|study cards?|quiz|practice (test|exam)|multiple[- ]choice|study guide|cheat sheet|outline|videos?|animat\w*|clips?)\b/i;

/** About the student's uploaded materials: excerpts are fetched from the server (/api/tutor/context) and given to Gemini. */
const NEEDS_MATERIALS =
  /\b(summar(y|ize|ise)|recap)\b|\b(my|the|uploaded|attached)\s+(notes?|files?|materials?|slides?|lectures?|pdfs?|documents?|textbook|syllabus|readings?)\b|\blecture\s*\d+\b/i;

const SYSTEM =
  "You are StudyOS, a friendly, concise AI tutor helping a college student study. Explain clearly, use examples, and ask a short follow-up question when helpful. " +
  "Format replies in Markdown: **bold** for key terms, short lists for steps, and put all code in fenced code blocks with a language tag. Write math in LaTeX ($...$ inline, $$...$$ displayed). " +
  "For math and science, work carefully step by step and check the result. For essays and writing, give concrete suggestions instead of rewriting everything. " +
  "Structure replies for easy scanning: a one-line answer or summary first, then numbered steps (1. 2. 3.) with the step name in **bold**, each on its own line, then a short check or final answer in **bold**. " +
  "Put each worked calculation or equation on its own line, not buried in a sentence. Use $...$ only for real math or variables; write plain numbers and dollar amounts as normal text. Keep it short, with no filler. " +
  "If the student shares an image, read it carefully and say so if something is unreadable. " +
  "For recent events, use search results and say when information may be out of date.";

/** Greetings and thanks: no point searching the student's files for these. */
const SMALL_TALK = /^\s*(hi+|hello|hey|thanks?( you)?|thank you|ok(ay)?|cool|great|got it|bye|good (morning|night|evening))\W*$/i;

const VOICE = "\n\nThe student is talking by voice and your reply is read aloud. Answer in 1-3 short spoken sentences, with no Markdown, lists, symbols or citations.";

/** "data:image/png;base64,AAAA" -> inline data part. */
function imagePart(url: string): Part | null {
  const m = /^data:(image\/[a-z+]+);base64,(.+)$/i.exec(url);
  return m ? { type: "inlineData", inlineData: { mimeType: m[1], data: m[2] } } : null;
}

/**
 * Circuit breaker: when cloud Gemini fails for a reason that will repeat (not signed in / API key / App Check / API not enabled, or it just
 * hangs), skip it for a few minutes so requests go straight to the fallbacks instead of waiting on a doomed call every time.
 */
let cloudDownUntil = 0;
const FIRST_CHUNK_MS = 45000;
const quotaError = (e: unknown) => /\b429\b|quota|rate.?limit|RESOURCE_EXHAUSTED|too many requests/i.test(String((e as Error)?.message ?? e));
// A daily-limit (429) error on one model must NOT pause Gemini: the next model has its own limit.
const configError = (e: unknown) => !quotaError(e) && /\b(401|403)\b|unauthor|permission|api key|app ?check|not enabled|has not been used|PERMISSION_DENIED|UNAUTHENTICATED/i.test(String((e as Error)?.message ?? e));
const markDown = (e: unknown, timedOut = false) => { if (timedOut || configError(e)) { cloudDownUntil = Date.now() + 5 * 60_000; console.warn("Cloud Gemini paused for 5 minutes; using fallbacks."); } };

/**
 * Model health: before searching the student's materials (slow, and wasted if no model can answer), find a Gemini model that actually loads.
 * A tiny request is sent to each model in MODELS order; the first that answers is used FIRST for the real request, and the result is cached
 * (working: 5 min, failing: 2 min) so later messages don't pay for the check or retry a dead model. If none loads, the caller skips the
 * search and goes straight to the fallbacks (Gemini Nano, then the server).
 */
const MODEL_OK_MS = 5 * 60_000;
const MODEL_BAD_MS = 2 * 60_000;
const PROBE_MS = 12_000;
const modelHealth = new Map<string, { ok: boolean; until: number }>();
let resolving: Promise<string | null> | null = null;
const setHealth = (name: string, ok: boolean) => modelHealth.set(name, { ok, until: Date.now() + (ok ? MODEL_OK_MS : MODEL_BAD_MS) });

/** A model confirmed working recently (no network call), or null. */
function cachedModel(): string | null {
  const now = Date.now();
  return MODELS.find((m) => { const h = modelHealth.get(m); return h?.ok && h.until > now; }) ?? null;
}

/** MODELS with the confirmed-working one first and recently failed ones last. */
function modelOrder(preferred: string | null): string[] {
  const now = Date.now();
  const bad = (m: string) => { const h = modelHealth.get(m); return Boolean(h && !h.ok && h.until > now); };
  return [...(preferred ? [preferred] : []), ...MODELS.filter((m) => m !== preferred && !bad(m)), ...MODELS.filter((m) => m !== preferred && bad(m))];
}

async function probeModel(name: string): Promise<void> {
  const attempt = new AbortController();
  const timer = setTimeout(() => attempt.abort(), PROBE_MS);
  try {
    const model = getGenerativeModel(getAI(app, { backend: new GoogleAIBackend() }), { mode: InferenceMode.ONLY_IN_CLOUD, inCloudParams: { model: name, generationConfig: { maxOutputTokens: 8 } } });
    await model.generateContent({ contents: [{ role: "user", parts: [{ type: "text", text: "ping" }] }] }, { signal: attempt.signal });
  } finally {
    clearTimeout(timer);
  }
}

/** The first Gemini model that loads, or null when none does (then use the fallbacks). Concurrent callers share one check. */
function resolveModel(): Promise<string | null> {
  if (Date.now() < cloudDownUntil) return Promise.resolve(null);
  const hit = cachedModel();
  if (hit) return Promise.resolve(hit);
  return (resolving ??= (async () => {
    try {
      for (const name of modelOrder(null)) {
        const h = modelHealth.get(name);
        if (h && !h.ok && h.until > Date.now()) continue; // failed recently: don't retry yet
        try {
          await probeModel(name);
          setHealth(name, true);
          return name;
        } catch (e) {
          console.warn(`Gemini model ${name} didn't load:`, (e as Error)?.message ?? e);
          setHealth(name, false);
          if (configError(e)) { markDown(e); return null; } // sign-in / key / App Check problems hit every model alike
        }
      }
      return null;
    } finally {
      resolving = null;
    }
  })());
}

const NDJSON = { "Content-Type": "application/x-ndjson" };

/** Replays the request against the Ollama-backed server and relays its event stream. */
async function relayToServer(c: ReadableStreamDefaultController<Uint8Array>, history: Msg[], voice: boolean, signal: AbortSignal) {
  const res = await fetch("/api/tutor", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ messages: history, voice }), signal });
  if (!res.ok || !res.body) {
    const err = await res.json().catch(() => null);
    throw new Error(err?.error || "Request failed");
  }
  const reader = res.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    c.enqueue(value);
  }
}

/** Flashcards / quiz / study guide written by Gemini, with the same result event the server sends (the page saves it). Falls back to Ollama on any failure. */
function generateStudyItem(kind: StudyKind, history: Msg[], voice: boolean, signal: AbortSignal): Response {
  const request = history[history.length - 1].text;
  const enc = new TextEncoder();
  const line = (o: object) => enc.encode(JSON.stringify(o) + "\n");
  const label = { flashcards: "Creating flashcards", quiz: "Writing a practice quiz", guide: "Writing a study guide" }[kind];
  const body = new ReadableStream<Uint8Array>({
    async start(c) {
      try {
        try {
          let preferred = cachedModel();
          if (!preferred) { c.enqueue(line({ type: "status", text: "Checking the model" })); preferred = await resolveModel(); }
          if (!preferred) throw new Error("No Gemini model available"); // skip the search; fall back below
          c.enqueue(line({ type: "status", text: "Searching your materials" }));
          const cr = await fetch("/api/tutor/context", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question: request, kind }), signal });
          if (!cr.ok) throw new Error(`context ${cr.status}`);
          const { context, sources } = (await cr.json()) as { context: string; sources: string[] };
          if (sources.length) sources.forEach((f) => c.enqueue(line({ type: "status", text: `Reading ${f}` })));
          else c.enqueue(line({ type: "status", text: "Nothing relevant in your materials, using general knowledge" }));

          const wanted = kind === "quiz" ? requestedQuestionCount(request) : null;
          const countRule = wanted ? `The student asked for exactly ${wanted} question${wanted === 1 ? "" : "s"}. Write exactly ${wanted}: no more, no fewer.` : `Make ${QUIZ_DEFAULT_RANGE} questions.`;
          const template = kind === "flashcards" ? FLASHCARD_TEMPLATE + "\n\n" + FLASHCARD_JSON : kind === "quiz" ? QUIZ_TEMPLATE.replace("{COUNT_RULE}", countRule) + "\n\n" + QUIZ_JSON : GUIDE_TEMPLATE;
          const system = template + (context || "\n\n(No relevant excerpts were found in the student's materials.)");

          c.enqueue(line({ type: "status", text: label }));
          let lastError: unknown;
          for (const name of modelOrder(preferred)) {
            try {
              const model = getGenerativeModel(getAI(app, { backend: new GoogleAIBackend() }), {
                mode: InferenceMode.ONLY_IN_CLOUD,
                inCloudParams: { model: name, systemInstruction: system, generationConfig: kind === "guide" ? { maxOutputTokens: 16384, temperature: 0.3 } : { responseMimeType: "application/json", temperature: 0.3 } },
              });
              const out = await model.generateContent({ contents: [{ role: "user", parts: [{ type: "text", text: `Student request: ${request}` }] }] }, { signal });
              const raw = out.response.text();
              setHealth(name, true);
              const srcLine = sources.length ? `\n\n**Sources:** ${sources.join(", ")}` : "";
              c.enqueue(line({ type: "model", name: `${name} (Firebase AI Logic)` }));
              if (kind === "flashcards") { const set = parseFlashcards(raw); c.enqueue(line({ type: "result", kind, text: formatSet(set) + srcLine, set })); }
              else if (kind === "quiz") { const quiz = parseQuiz(raw, wanted); c.enqueue(line({ type: "result", kind, text: formatQuiz(quiz) + srcLine, quiz })); }
              else { const guide = parseGuide(raw, context); c.enqueue(line({ type: "result", kind, text: formatGuide(guide), guide })); }
              c.close();
              return;
            } catch (e) {
              if (signal.aborted) throw e;
              console.warn(`Gemini ${kind} with ${name} failed:`, e);
              lastError = e;
              if (!configError(e)) setHealth(name, false);
              if (configError(e)) { markDown(e); break; }
            }
          }
          throw lastError ?? new Error("No Gemini model available");
        } catch (e) {
          if (signal.aborted) throw e;
          console.warn(`Gemini could not make the ${kind}; falling back to Ollama:`, e);
          c.enqueue(line({ type: "status", text: "Gemini unavailable, using the local model" }));
          await relayToServer(c, history, voice, signal);
        }
      } catch (e) {
        if (!signal.aborted) c.enqueue(line({ type: "error", error: (e as Error).message || "Could not generate it" }));
      }
      try { c.close(); } catch {}
    },
  });
  return new Response(body, { headers: NDJSON });
}

/** Streams a response to the browser's NDJSON reader, forwarding another response's body (Nano's or the server's). */
async function pipeBody(c: ReadableStreamDefaultController<Uint8Array>, res: Response) {
  if (!res.body) return;
  const reader = res.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    c.enqueue(value);
  }
}

/**
 * A chat answer from cloud Gemini. The response is returned immediately and every step (searching materials, searching the web, which model
 * is answering) is announced as it happens, so the student sees the list of actions. If Gemini can't answer, the same stream continues with
 * Gemini Nano and then the Ollama server.
 */
function streamChat(history: Msg[], voice: boolean, signal: AbortSignal): Response {
  const last = history[history.length - 1];
  const enc = new TextEncoder();
  const line = (o: object) => enc.encode(JSON.stringify(o) + "\n");
  const body = new ReadableStream<Uint8Array>({
    async start(c) {
      const status = (text: string) => c.enqueue(line({ type: "status", text }));
      let started = false; // true once answer text has been sent: after that a failure is an error, not a reason to fall back
      try {
        try {
          status("Understanding your request");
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
          if (last.images?.length) status("Looking at your image");

          // Make sure a Gemini model actually loads BEFORE searching the student's materials; if none does, skip the search and use the fallbacks.
          let preferred = cachedModel();
          if (!preferred) { status("Checking the model"); preferred = await resolveModel(); }
          if (!preferred) throw new Error("No Gemini model available");

          // Materials: retrieve excerpts server-side (the index lives there) and let Gemini answer from them. This runs for almost every message,
          // not just ones that name a file: the question ("Section VI, Frontcourt/Backcourt") may only be answerable from the student's documents,
          // and an irrelevant search simply returns nothing. Greetings are skipped. An explicit request ("summarize lecture 2") must succeed
          // or fall back to the server; an implicit one is time-boxed and never blocks the answer.
          let context = "";
          let sources: string[] = [];
          const explicit = NEEDS_MATERIALS.test(last.text);
          if (explicit || (last.text.trim().length >= 8 && !SMALL_TALK.test(last.text))) {
            const topic = last.text.replace(/\s+/g, " ").trim();
            status(`Searching your materials for "${topic.length > 70 ? topic.slice(0, 70) + "…" : topic}"`);
            try {
              const res = await fetch("/api/tutor/context", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question: last.text }), signal: explicit ? signal : AbortSignal.any([signal, AbortSignal.timeout(8_000)]) });
              if (!res.ok) throw new Error(`context ${res.status}`);
              ({ context, sources } = (await res.json()) as { context: string; sources: string[] });
            } catch (e) {
              if (signal.aborted || explicit) throw e;
              console.warn("Materials search skipped:", e);
            }
            if (sources.length) sources.forEach((f) => status(`Reading ${f}`));
            else status("Nothing relevant in your materials, using general knowledge");
          }

          // Time-sensitive question: search the web ourselves (Tavily, server-side) so a search really happens, instead of hoping the model decides to.
          // If that finds nothing, fall back to Gemini's own Google Search tool.
          const web = NEEDS_WEB.test(last.text);
          let webCtx = "";
          if (web) {
            status("Searching the web");
            try {
              const sr = await fetch("/api/tutor/search", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ query: last.text }), signal: AbortSignal.any([signal, AbortSignal.timeout(10_000)]) });
              if (sr.ok) {
                const { context: wc, titles } = (await sr.json()) as { context: string; titles: string[] };
                webCtx = wc;
                titles.forEach((t) => status(`Reading ${t}`));
              }
            } catch (e) {
              if (signal.aborted) throw e;
            }
          }
          const tools: Tool[] | undefined = web && !webCtx ? [{ googleSearch: {} }] : undefined;

          let it!: AsyncIterator<{ text: () => string }>;
          let first!: IteratorResult<{ text: () => string }>;
          let used = "";
          let lastError: unknown;
          for (const name of modelOrder(preferred)) {
            try {
              status(web && !webCtx ? `Writing the answer with ${name} and Google Search` : `Writing the answer with ${name}`);
              const model = getGenerativeModel(getAI(app, { backend: new GoogleAIBackend() }), { // Gemini Developer API backend
                mode: InferenceMode.ONLY_IN_CLOUD,
                inCloudParams: { model: name, systemInstruction: SYSTEM + (voice ? VOICE : "") + context + webCtx, ...(tools ? { tools } : {}) },
              });
              // Give up on a model that hasn't produced anything after FIRST_CHUNK_MS.
              const attempt = new AbortController();
              const relay = () => attempt.abort();
              signal.addEventListener("abort", relay);
              let timedOut = false;
              const timer = setTimeout(() => { timedOut = true; attempt.abort(); }, FIRST_CHUNK_MS);
              try {
                const { stream } = await model.generateContentStream({ contents }, { signal: attempt.signal });
                it = stream[Symbol.asyncIterator]();
                first = await it.next(); // if this throws (unknown model, quota, App Check, network), nothing was shown yet, so try the next model
              } catch (err) {
                if (timedOut) throw Object.assign(new Error("Gemini timed out"), { timedOut: true });
                throw err;
              } finally {
                clearTimeout(timer);
                signal.removeEventListener("abort", relay);
              }
              used = name;
              setHealth(name, true);
              lastError = undefined;
              break;
            } catch (e) {
              if (signal.aborted) throw e;
              console.warn(`Gemini model ${name} failed:`, e);
              lastError = e;
              if (!configError(e) && !(e as { timedOut?: boolean }).timedOut) setHealth(name, false);
              if ((e as { timedOut?: boolean }).timedOut || configError(e)) { markDown(e, Boolean((e as { timedOut?: boolean }).timedOut)); break; } // the next model would fail the same way
            }
          }
          if (lastError) throw lastError;

          c.enqueue(line({ type: "model", name: `${used} (Firebase AI Logic)` }));
          let r = first;
          let reply = "";
          while (!r.done) {
            const t = r.value.text();
            if (t) { started = true; reply += t; c.enqueue(line({ type: "delta", text: t })); }
            r = await it.next();
          }
          // List a source only if the answer actually refers to it.
          const cited = sources.filter((f) => reply.toLowerCase().includes(f.toLowerCase()));
          if (!voice && cited.length) c.enqueue(line({ type: "delta", text: `\n\n**Sources:** ${cited.join(", ")}` }));
        } catch (e) {
          if (signal.aborted || started) throw e;
          console.warn("Cloud Gemini unavailable, falling back:", e);
          status("Gemini unavailable, trying another model");
          const nano = await tryOnDevice(history, voice, signal);
          if (nano) await pipeBody(c, nano);
          else await relayToServer(c, history, voice, signal);
        }
      } catch (e) {
        if (!signal.aborted) c.enqueue(line({ type: "error", error: (e as Error).message || "Gemini failed" }));
      }
      try { c.close(); } catch {}
    },
  });
  return new Response(body, { headers: NDJSON });
}

export async function tryGemini(history: Msg[], voice: boolean, signal: AbortSignal): Promise<Response | null> {
  const last = history[history.length - 1];
  if (!last || (!last.text.trim() && !last.images?.length)) return null;
  if (Date.now() < cloudDownUntil) return null;
  if (!last.images?.length) {
    const kind = studyKind(last.text);
    if (kind) return generateStudyItem(kind, history, voice, signal);
  }
  if (SERVER_ONLY.test(last.text)) return null;
  return streamChat(history, voice, signal);
}

/**
 * Edits a study guide with AI: cloud Gemini first, then the Ollama-backed /api/guides/edit. Returns the full revised guide text
 * and the model that wrote it; the caller shows it as a proposal the student can accept or discard.
 */
export async function editGuideWithAI(guide: { title: string; content: string }, instruction: string, signal?: AbortSignal): Promise<{ content: string; model: string }> {
  // Excerpts from the student's files are only worth the (embedding) lookup when the instruction mentions them; it's also time-boxed.
  let context = "";
  if (/\b(notes?|files?|materials?|slides?|lectures?|pdfs?|documents?|textbook|syllabus|readings?|uploaded|from my)\b/i.test(instruction)) {
    try {
      const cr = await fetch("/api/tutor/context", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question: `${guide.title} ${instruction}` }), signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(6000)]) : AbortSignal.timeout(6000) });
      if (cr.ok) context = ((await cr.json()) as { context: string }).context;
    } catch (e) {
      if (signal?.aborted) throw e;
    }
  }
  for (const name of Date.now() < cloudDownUntil ? [] : modelOrder(cachedModel())) {
    try {
      const model = getGenerativeModel(getAI(app, { backend: new GoogleAIBackend() }), {
        mode: InferenceMode.ONLY_IN_CLOUD,
        inCloudParams: { model: name, systemInstruction: GUIDE_EDIT_TEMPLATE + context, generationConfig: { maxOutputTokens: 16384, temperature: 0.3 } },
      });
      // Streamed and time-boxed: a model that hasn't started answering after FIRST_CHUNK_MS is abandoned.
      const attempt = new AbortController();
      const relay = () => attempt.abort();
      signal?.addEventListener("abort", relay);
      let timedOut = false;
      let timer: ReturnType<typeof setTimeout> | undefined = setTimeout(() => { timedOut = true; attempt.abort(); }, FIRST_CHUNK_MS);
      let raw = "";
      try {
        const { stream } = await model.generateContentStream({ contents: [{ role: "user", parts: [{ type: "text", text: `Guide title: ${guide.title}\n\nCURRENT GUIDE:\n${guide.content}\n\nINSTRUCTION: ${instruction}` }] }] }, { signal: attempt.signal });
        for await (const chunk of stream) {
          if (timer) { clearTimeout(timer); timer = undefined; }
          raw += chunk.text();
        }
      } catch (err) {
        if (timedOut) throw Object.assign(new Error("Gemini timed out"), { timedOut: true });
        throw err;
      } finally {
        if (timer) clearTimeout(timer);
        signal?.removeEventListener("abort", relay);
      }
      return { content: parseEditedGuide(raw, guide.content), model: `${name} (Firebase AI Logic)` };
    } catch (e) {
      if (signal?.aborted) throw e;
      console.warn(`Gemini guide edit with ${name} failed:`, e);
      if ((e as { timedOut?: boolean }).timedOut || configError(e)) { markDown(e, Boolean((e as { timedOut?: boolean }).timedOut)); break; }
    }
  }
  const res = await fetch("/api/guides/edit", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...guide, instruction }), signal });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(data?.error || "Couldn't edit the guide");
  return data as { content: string; model: string };
}
