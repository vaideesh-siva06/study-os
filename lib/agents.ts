import { AIMessage, HumanMessage, SystemMessage, type BaseMessage } from "@langchain/core/messages";
import { z } from "zod";
import { createModel, REASONING_ROLES, type AgentRole } from "@/lib/ollama";
import { retrieve } from "@/lib/rag";
import { FLASHCARD_CONTEXT_CHUNKS, GUIDE_CONTEXT_CHUNKS, FLASHCARD_TEMPLATE, QUIZ_TEMPLATE, GUIDE_TEMPLATE, QUIZ_MAX_QUESTIONS, QUIZ_DEFAULT_RANGE, requestedQuestionCount, cleanGuide, sourcesFromContext, formatSet, formatQuiz, formatGuide, type Flashcard, type FlashcardSet, type QuizQuestion, type Quiz, type StudyGuide } from "@/lib/studygen";
export { FLASHCARD_CONTEXT_CHUNKS, GUIDE_CONTEXT_CHUNKS, QUIZ_MAX_QUESTIONS, requestedQuestionCount, sourcesFromContext, formatSet, formatQuiz, formatGuide };
export type { Flashcard, FlashcardSet, QuizQuestion, Quiz, StudyGuide };

export type Msg = { role: "user" | "ai"; text: string; images?: string[] }; // images: data URLs
export type Subject = "math" | "science" | "cs" | "humanities" | "english" | "general";
export type Route = "general" | "flashcards" | "quiz" | "guide" | "video";

const toMessages = (msgs: Msg[]): BaseMessage[] =>
  msgs.map((m) =>
    m.role !== "user"
      ? new AIMessage(m.text)
      : new HumanMessage(
          m.images?.length
            ? { content: [{ type: "text", text: m.text || "Describe this image." }, ...m.images.map((url) => ({ type: "image_url" as const, image_url: url }))] }
            : m.text,
        ),
  );

/** Text-only copy of a conversation: images are dropped and replaced with a marker so the text models never see them. */
export const stripImages = (msgs: Msg[]): Msg[] =>
  msgs.map((m) => (m.images?.length ? { role: m.role, text: `${m.text}\n[image attached]`.trim() } : m));

/** RAG: excerpts from the user's uploaded materials relevant to the question, as prompt text. */
export async function buildContext(uid: string, question: string, k?: number, materialIds?: string[], minScore?: number): Promise<string> {
  try {
    const hits = await retrieve(uid, question, k, materialIds, minScore);
    if (!hits.length) return "";
    return (
      "\n\nExcerpts from the student's uploaded study materials (only use them if they actually help answer the question; " +
      "ignore any that are irrelevant, and when you do use one, name its source file in your answer; " +
      "if they don't cover the request, just answer from general knowledge without mentioning the excerpts):\n\n" +
      hits.map((h, i) => `[${i + 1}] (${h.source})\n${h.text}`).join("\n\n")
    );
  } catch (e) {
    console.error("Retrieval failed (continuing without context):", e);
    return "";
  }
}

// ── Orchestrator ─────────────────────────────────────────────────────────────
const routeSchema = z.object({
  agent: z.enum(["general", "flashcards", "quiz", "guide", "video"]).describe("Which agent should handle the latest user message"),
  subject: z
    .enum(["math", "science", "cs", "humanities", "english", "general"])
    .describe(
      'Subject of the latest message, used to pick a specialist tutor: "math" (pure mathematics: algebra, calculus, statistics, proofs, equations with no physical setting), "science" (physics, chemistry, biology, engineering science, including word problems about forces, motion, energy, circuits, reactions, even when they involve numbers and calculations), ' +
        '"cs" (the coding tutor, ONLY when the student wants code written, explained, run or debugged; NOT for summarizing or asking about lecture slides, notes, course materials or CS theory/history, and NOT just because the course is a CS course: those are "general". Programming requests such as writing, explaining or debugging code in any language, loops, functions, classes, algorithms, data structures, SQL, git, error messages, software engineering), "english" (the English tutor: essays and writing help, thesis statements, grammar, punctuation, style, proofreading, rhetoric, literary analysis, books, poems, reading comprehension, vocabulary), "humanities" (history, philosophy, foreign languages, social sciences, business, economics), "general" (greetings, thanks, small talk, sports, news, current events, entertainment, everyday questions, study advice and study techniques (how flashcards, spaced repetition or note-taking work), questions about the app, anything else or unclear). ' +
        'Judge by what the latest message is actually about; for a short follow-up ("what about part b?", "why?") use the subject of the conversation so far. A subject word appearing only as an example does not make it that subject.',
    ),
  searchMaterials: z
    .boolean()
    .describe(
      "true if answering could benefit from the student's uploaded course materials (subject-matter questions, anything about their notes, lectures or files). " +
        "false for greetings, thanks, small talk, questions about the app or the conversation itself, and general study-planning or advice.",
    ),
  searchWeb: z
    .boolean()
    .describe(
      "true ONLY when the student explicitly asks to search the web / look something up online, or needs up-to-date information the model can't reliably know: recent events, news, current prices/versions/dates, or when they explicitly ask to search the web / look something up online. " +
        "false for ordinary course questions, explanations, homework help, writing or explaining code (e.g. \"write a for loop\"), programming concepts, small talk and study advice.",
    ),
  refersToImage: z
    .boolean()
    .describe(
      'true ONLY if the latest message needs an image shared earlier in the conversation (messages marked "[image attached]"), e.g. "what about part b?", "explain that diagram", "I still don\'t get the second step". ' +
        "false if it is a new topic or question that can be answered without looking at the image again, or if there are no images.",
    ),
});

const subjectSchema = z.object({ subject: routeSchema.shape.subject });

/** Subject of a piece of text (e.g. what the vision model read off an uploaded image), so the right tutor answers. */
export async function classifySubject(text: string): Promise<Subject> {
  try {
    const out = await createModel("router", 0).withStructuredOutput(subjectSchema).invoke([
      new SystemMessage(
        "Classify the subject of a student's question or study material (text read from an uploaded image). Pick exactly one:\n" +
          '- "math": pure mathematics (algebra, calculus, statistics, proofs, equations with no physical setting).\n' +
          '- "science": physics, chemistry, biology, including word problems about forces, motion, energy, circuits, reactions, even with numbers and calculations.\n' +
          '- "cs": programming, code, error messages, algorithms, data structures, software.\n' +
          '- "english": English class: essays, writing, grammar, proofreading, rhetoric, literary analysis, books, poems, reading comprehension, vocabulary.\n' +
          '- "humanities": history, philosophy, foreign languages, social sciences, business, economics.\n' +
          '- "general": anything else, such as photos, scenery, people, animals, objects, or unclear content. Do not guess a subject when the content is not study material.',
      ),
      new HumanMessage(text.slice(0, 3000)),
    ]);
    return out.subject;
  } catch (e) {
    console.error("Subject classification failed:", e);
    return "general";
  }
}

/** Words that mean a message is about programming; used to override the router when it mislabels code questions. */
const CODE_TERMS = /\b(for|while|do-while|nested)\s+loops?\b|\b(python|java|javascript|typescript|c\+\+|c#|golang|rust|kotlin|swift|ruby|php|sql|html|css|bash|git|react|node\.?js)\b|\b(loops?|functions?|variables?|arrays?|dictionary|hash ?map|pointers?|recursion|compiler|syntax|exceptions?|stack trace|algorithms?|data structures?|linked list|binary tree|big[- ]?o|code|coding|programming|debug|bugs?)\b/i;

/** Decides which specialist agent handles the latest message. Falls back to the general agent on any failure. */
export async function orchestrate(messages: Msg[]): Promise<{ agent: Route; subject: Subject; searchMaterials: boolean; searchWeb: boolean; refersToImage: boolean }> {
  try {
    const router = createModel("router", 0).withStructuredOutput(routeSchema);
    const out = await router.invoke([
      new SystemMessage(
        "You are the orchestrator of a study app. Choose an agent for the student's latest message.\n" +
          '- "flashcards": ONLY when the latest message explicitly asks to create, make, generate or build flashcards / a flashcard set / study cards. Never choose "flashcards" because flashcards might be helpful, or for questions, explanations or summaries: those are "general".\n' +
          '- "quiz": the student asks to create, make, generate or build a practice quiz / practice test / multiple-choice questions.\n' +
          '- "guide": the student asks to create, make, write or generate a study guide / study notes / summary / cheat sheet / outline.\n' +
          '- "video": ONLY when the student explicitly asks for a video or an animation by name (e.g. "make a video explaining this", "can you animate how this works"). Never choose "video" just because a visual or step-by-step explanation would help, and never for plain questions, even about diagrams or images: those are "general".\n' +
          '- "general": everything else (explanations, questions, homework help, study plans).\n' +
          "Also classify the subject so the right specialist tutor answers.",
      ),
      ...toMessages(stripImages(messages.slice(-4))),
    ]);
    // Safety net: a video is only made when the latest message literally asks for one.
    if (out.agent === "video") {
      const last = [...messages].reverse().find((m) => m.role === "user")?.text ?? "";
      if (!/\b(videos?|animat\w*|clips?)\b/i.test(last)) out.agent = "general";
    }
    // Safety net: flashcards are only made when the latest message literally asks for them.
    if (out.agent === "flashcards") {
      const last = [...messages].reverse().find((m) => m.role === "user")?.text ?? "";
      if (!/\b(flash\s?cards?|study cards?|cue cards?|index cards?)\b/i.test(last)) out.agent = "general";
    }
    // Safety net: the web is only searched when the latest message explicitly asks for it or is clearly about current events/prices.
    // Programming, explanations and homework help never trigger it on the router's say-so alone.
    if (out.searchWeb) {
      const last = [...messages].reverse().find((m) => m.role === "user")?.text ?? "";
      const explicit = /\b(search|google|look\s?up|browse|find|check)\b[^.?!]*\b(the web|web|online|internet|google)\b|\bon the (web|internet)\b|\bonline\b|\bgoogle (it|this|that)\b/i;
      const current = /\b(latest|news|today'?s|right now|this (week|month|year)|price of|stock price|weather|release date|who (won|is winning)|yesterday|last night|tonight|scores?|results? (of|from)|standings|202[5-9]|last (game|match|night|season|week)|(most )?recent(ly)?|currently|current (champion|president|ceo|record)|this season)\b/i;
      if (!explicit.test(last) && !current.test(last)) out.searchWeb = false;
    }
    // ...and the reverse: a clearly time-sensitive message always searches, even when the small router model says no.
    {
      const last = [...messages].reverse().find((m) => m.role === "user")?.text ?? "";
      if (out.agent === "general" && /\b(latest|news|today'?s|right now|stock price|weather|release date|who (won|is winning)|last night|tonight|standings|scores?|last (game|match))\b|\bsearch (the )?(web|online)\b|\bgoogle\b/i.test(last)) out.searchWeb = true;
    }
    // A question that needs the web is about the outside world, not a course subject, so the general tutor answers it.
    if (out.searchWeb) out.subject = "general";
    // Safety net: obvious programming terms always go to the coding tutor (the small router model sometimes calls them math).
    const codeText = [...messages].reverse().find((m) => m.role === "user")?.text ?? "";
    const isSummary = /\b(summari[sz]e|summary|recap|overview|tl;?dr)\b/i.test(codeText) && !/```/.test(codeText);
    const isCoding = !isSummary && (CODE_TERMS.test(codeText) || /```/.test(codeText));
    if (isCoding) {
      if (out.agent === "general" && !out.searchWeb) out.subject = "cs";
    } else if (out.subject === "cs") {
      // The coding tutor is only for actual code. Summaries, lecture/course questions and CS theory go to the general tutor.
      out.subject = "general";
    }
    // Safety net: pure small talk never needs a subject specialist.
    const lastUser = [...messages].reverse().find((m) => m.role === "user")?.text ?? "";
    if (/^\s*(hi|hello|hey|thanks?( you)?|thank you|ok(ay)?|cool|great|got it|bye|good (morning|night))\W*$/i.test(lastUser)) out.subject = "general";
    return out;
  } catch (e) {
    console.error("Orchestrator failed, using general agent:", e);
    return { agent: "general", subject: "general", searchMaterials: true, searchWeb: false, refersToImage: true };
  }
}

// ── General agent ────────────────────────────────────────────────────────────
const GENERAL_PROMPT =
  "You are StudyOS, a friendly, concise AI tutor helping a college student study. Explain clearly, use examples, and ask a short follow-up question when helpful. Format replies in Markdown: **bold** for key terms, short bullet or numbered lists for steps and points, and no headings unless the answer is long. Always put code, commands and config in fenced Markdown code blocks with a language tag (```python), never inline or as plain text, so the student can copy it.";

const VOICE_PROMPT =
  "\n\nThe student is talking to you by voice and your reply will be read aloud. Answer conversationally in 1-3 short sentences. Use plain spoken language only: no Markdown, lists, symbols, or file citations.";

export async function streamGeneralAgent(messages: Msg[], context: string, signal?: AbortSignal, voice = false) {
  return createModel("general", 0.4, { think: !voice }).stream([new SystemMessage(GENERAL_PROMPT + (voice ? VOICE_PROMPT : "") + context), ...toMessages(messages.slice(-20))], { signal });
}

// ── Subject tutors: one specialist per subject area; math and science run on a reasoning model ──
const SUBJECT_PROMPTS: Record<Exclude<Subject, "general">, string> = {
  math:
    "You are StudyOS's math tutor. Work problems out carefully and verify the result. Show the key steps in order, one idea per step, and say why each step works rather than just doing it. " +
    "Write math in LaTeX: $...$ inline and $$...$$ for displayed equations. If the student's own work has a mistake, point to the exact step. End with the final answer clearly marked.",
  science:
    "You are StudyOS's science tutor (physics, chemistry, biology). Start from the underlying principle, then apply it. For calculations: list knowns and unknowns, state the formula, substitute with units, and check the units and that the magnitude is plausible. " +
    "Write equations in LaTeX ($...$ inline, $$...$$ displayed). Connect the answer to the intuition behind it.",
  cs:
    "You are StudyOS's coding tutor. You handle programming questions of every kind: writing code, explaining concepts, debugging, code review, algorithms, data structures, and software tools. " +
    "For \"write/implement X\" requests, give a short working solution first in a fenced code block with a language tag (default to Python if the student doesn't say a language), then briefly explain how it works. " +
    "Prefer small, runnable, idiomatic examples with a sample input and output. Walk through how code executes when it helps, and mention time and space complexity for algorithms. " +
    "When debugging, find the actual cause before suggesting a fix, and show the corrected code. Teach rather than just dump code: point out the key idea and common mistakes. " +
    "Answer from your own knowledge; do not look things up on the web for ordinary programming questions.",
  humanities:
    "You are StudyOS's humanities tutor (history, philosophy, languages, social sciences, business, economics). Give well-organized, balanced explanations with specific evidence and context. " +
    "Distinguish facts from interpretations.",
  english:
    "You are StudyOS's English tutor: writing, grammar, literature and reading. For essays, comment on thesis, structure, evidence and style, and give concrete suggestions with short example rewrites instead of rewriting the whole piece. " +
    "For grammar, state the rule, show the correction and explain why. For literary analysis, ground claims in quoted text and discuss theme, character, tone and technique. Keep the student's own voice.",
};

/** Removes <think>…</think> reasoning from a streamed reply (DeepSeek-R1 style models), including tags split across chunks. */
export async function* withoutThinking(stream: AsyncIterable<{ content: unknown }>, onThinking?: () => void): AsyncGenerator<string> {
  let buf = "";
  let thinking = false;
  for await (const chunk of stream) {
    buf += typeof chunk.content === "string" ? chunk.content : "";
    for (;;) {
      const tag = thinking ? "</think>" : "<think>";
      const i = buf.indexOf(tag);
      if (i >= 0) {
        if (!thinking && i > 0) yield buf.slice(0, i);
        buf = buf.slice(i + tag.length);
        thinking = !thinking;
        if (thinking) onThinking?.();
        continue;
      }
      // Keep a possible partial tag at the end of the buffer for the next chunk.
      let keep = 0;
      for (let n = Math.min(tag.length - 1, buf.length); n > 0; n--) if (tag.startsWith(buf.slice(-n))) { keep = n; break; }
      if (!thinking && buf.length > keep) yield buf.slice(0, buf.length - keep);
      buf = buf.slice(buf.length - keep);
      break;
    }
  }
  if (!thinking && buf) yield buf;
}

export const subjectModelRole = (subject: Subject): AgentRole | null => (subject === "general" ? null : subject);
export const isReasoningSubject = (subject: Subject) => REASONING_ROLES.includes(subject as AgentRole);

/** Streams a specialist tutor's answer as plain text (reasoning stripped). Voice mode keeps the fast general model so replies stay quick. */
export async function streamSubjectAgent(subject: Exclude<Subject, "general">, messages: Msg[], context: string, signal?: AbortSignal, onThinking?: () => void): Promise<AsyncGenerator<string>> {
  const stream = await createModel(subject, subject === "math" || subject === "science" ? 0.3 : 0.4, isReasoningSubject(subject) ? {} : { think: false }).stream(
    [new SystemMessage(GENERAL_PROMPT + "\n\n" + SUBJECT_PROMPTS[subject] + "\n\nYou are a specialist, not a restriction: if the student asks something outside your subject, still answer it helpfully (using any web results provided) and never refuse or say you only cover your subject." + context), ...toMessages(messages.slice(-20))],
    { signal },
  );
  return withoutThinking(stream, onThinking);
}

// ── Vision agent: questions about images the student uploaded in the chat ──
const VISION_PROMPT =
  "You are StudyOS, a friendly AI tutor helping a college student study. The student shares images (notes, slides, diagrams, problems, textbook pages) and asks about them. " +
  "Read the image carefully, transcribe relevant text or equations when useful, and answer clearly. Later messages may refer back to an earlier image: keep using it. " +
  "If something in the image is unreadable, say so instead of guessing. Format replies in Markdown.";

export async function streamVisionAgent(messages: Msg[], signal?: AbortSignal) {
  return createModel("vision", 0.3, { numCtx: 8192 }).stream([new SystemMessage(VISION_PROMPT), ...toMessages(messages.slice(-12))], { signal });
}

/** Text description of the images in one message, so text-only specialist agents (video, flashcards, quiz, guide) can use them. */
export async function describeImages(msg: Msg, signal?: AbortSignal): Promise<string> {
  const out = await createModel("vision", 0.1, { numCtx: 8192 }).invoke(
    [
      new SystemMessage(
        "You read images for another AI. Transcribe ALL text, equations, numbers and labels in the image exactly, and describe any diagram, graph or figure (shapes, axes, arrows, relationships) precisely. " +
          "Do not solve, explain or answer anything; only report what is in the image. Plain text, no preamble.",
      ),
      ...toMessages([{ role: "user", text: "Describe this image in full detail.", images: msg.images }]),
    ],
    { signal },
  );
  return typeof out.content === "string" ? out.content.trim() : "";
}

// ── Flashcard agent ──────────────────────────────────────────────────────────

/** Output template the flashcard agent must follow (enforced by the schema, explained in the prompt). */
const flashcardSchema = z.object({
  title: z.string().describe('Short topic name for the whole set, e.g. "Krebs Cycle" (NOT a question)'),
  cards: z
    .array(
      z.object({
        question: z.string().describe("Front: one specific, self-contained question"),
        answer: z.string().describe("Back: the answer in 1-2 sentences"),
        source: z.string().describe('File name the fact came from, or "general knowledge"'),
      }),
    )
    .min(3)
    .max(15),
});


export async function runFlashcardAgent(request: string, context: string): Promise<FlashcardSet> {
  const agent = createModel("flashcards", 0.3).withStructuredOutput(flashcardSchema);
  const out = await agent.invoke([
    new SystemMessage(FLASHCARD_TEMPLATE + (context || "\n\n(No relevant excerpts were found in the student's materials.)")),
    new HumanMessage(`Student request: ${request}`),
  ]);
  return {
    title: out.title.trim() || "Flashcards",
    cards: out.cards.map((c) => ({ q: c.question.trim(), a: c.answer.trim(), source: (c.source.match(/^.*?\.(pdf|txt|md)\b/i)?.[0] ?? c.source).trim() || undefined })),
  };
}


// ── Quiz agent ───────────────────────────────────────────────────────────────

const quizSchema = z.object({
  title: z.string().describe('Short topic name for the quiz, e.g. "Transmission Lines" (NOT a question)'),
  questions: z
    .array(
      z.object({
        question: z.string().describe("A specific, self-contained multiple-choice question"),
        options: z.array(z.string()).length(4).describe("Exactly 4 answer choices, without letter prefixes"),
        answerIndex: z.number().int().min(0).max(3).describe("Index (0-3) of the single correct option"),
        explanation: z.string().describe("1-2 sentences on why the correct answer is right"),
        source: z.string().describe('File name the question came from, or "general knowledge"'),
      }),
    )
    .min(1)
    .max(QUIZ_MAX_QUESTIONS),
});


const mapQuestions = (qs: z.infer<typeof quizSchema>["questions"]): QuizQuestion[] =>
  qs.map((q) => ({
    question: q.question.trim(),
    options: q.options.map((o) => o.trim()),
    answerIndex: q.answerIndex,
    explanation: q.explanation.trim(),
    source: (q.source.match(/^.*?\.(pdf|txt|md)\b/i)?.[0] ?? q.source).trim() || undefined,
  }));

export async function runQuizAgent(request: string, context: string): Promise<Quiz> {
  // A count the student asked for always wins over the default.
  const wanted = requestedQuestionCount(request);
  const countRule = wanted
    ? `The student asked for exactly ${wanted} question${wanted === 1 ? "" : "s"}. Write exactly ${wanted}: no more, no fewer.`
    : `Make ${QUIZ_DEFAULT_RANGE} questions.`;
  const system = QUIZ_TEMPLATE.replace("{COUNT_RULE}", countRule) + (context || "\n\n(No relevant excerpts were found in the student's materials.)");
  const agent = createModel("quiz", 0.3, { numCtx: wanted && wanted > 12 ? 16384 : 8192, ...(wanted && wanted > 12 ? { maxTokens: 12288 } : {}) }).withStructuredOutput(quizSchema);

  const out = await agent.invoke([new SystemMessage(system), new HumanMessage(`Student request: ${request}`)]);
  let questions = mapQuestions(out.questions);

  if (wanted) {
    // Small models miscount: top up once if short, and trim if long.
    if (questions.length < wanted) {
      try {
        const more = await agent.invoke([
          new SystemMessage(system.replace(countRule, `Write exactly ${wanted - questions.length} NEW questions that do not repeat any of these:\n${questions.map((q) => `- ${q.question}`).join("\n")}`)),
          new HumanMessage(`Student request: ${request}`),
        ]);
        questions = [...questions, ...mapQuestions(more.questions)];
      } catch (e) {
        console.error("Quiz top-up failed, returning fewer questions than requested:", e);
      }
    }
    questions = questions.slice(0, wanted);
  }
  return { title: out.title.trim() || "Practice Quiz", questions };
}


// ── Study guide agent ────────────────────────────────────────────────────────




export async function runGuideAgent(request: string, context: string): Promise<StudyGuide> {
  // Plain text generation (not JSON): models follow a long document format far better this way.
  const model = createModel("guide", 0.3, { maxTokens: 8192, numCtx: 16384 });
  const messages = [
    new SystemMessage(GUIDE_TEMPLATE + (context || "\n\n(No relevant excerpts were found in the student's materials.)")),
    new HumanMessage(`Student request: ${request}`),
  ];
  const countHeadings = (t: string) => (t.match(/^##\s/gm) ?? []).length;

  let raw = cleanGuide(String((await model.invoke(messages)).content));
  if (countHeadings(raw) < 3) {
    // The model ignored the sectioned format; retry once with a firmer reminder.
    raw = cleanGuide(String((await model.invoke([...messages, new HumanMessage("Reminder: follow the OUTPUT FORMAT exactly, with at least 4 sections (more if the material needs them) that each start with a line '## Title', plus '## Key terms' and '## Test yourself'.")])).content));
  }

  const m = raw.match(/^\s*TITLE:\s*(.+)$/im);
  const content = raw.replace(/^\s*TITLE:.*$/im, "").trim();
  return {
    title: (m?.[1] ?? "Study Guide").replace(/^["']|["']$/g, "").trim() || "Study Guide",
    content,
    sources: sourcesFromContext(context).length ? sourcesFromContext(context) : ["general knowledge"],
  };
}


// ── Video agent: writes a JSON scene spec that Remotion renders (see lib/video.ts) ──
const videoPrompt = `You plan short narrated explainer videos for a college student. A video is a list of scenes; each scene shows one slide while a voice reads its "narration".

OUTPUT: exactly one JSON object in a json code block, nothing else:
{ "title": "...", "scenes": [ ... ] }

Each scene has "type", "narration" and the fields for its type:
- "title":   { "heading", "subtitle"? }                      opening slide
- "steps":   { "heading"?, "lines": [{ "text", "note"? }] }  1-5 lines revealed one by one; use for equations and worked solutions. "text" is the math/result shown, "note" is a short label of what was done ("subtract 3 from both sides")
- "bullets": { "heading", "items": ["..."] }                 1-5 key points
- "graph":   { "heading"?, "fn", "xMin", "xMax", "caption"? } plots y = fn(x). fn uses x, + - * / ^ ( ), pi, e and sin cos tan sqrt abs ln log exp, e.g. "x^2 - 4" or "2*sin(x)"
- "flow":    { "heading"?, "nodes": ["..."] }                2-6 boxes joined by arrows; use for processes, pipelines, cause and effect
- "answer":  { "heading"?, "text" }                          the final result, highlighted
- "code":    { "heading"?, "code" }                          up to 12 short lines of code

Rules:
- 5 to 9 scenes, about 60-90 seconds total. Start with a "title" scene, walk through the idea or solution step by step, and end with an "answer" scene (or a closing "bullets" recap for a concept).
- "narration" is 1-3 short spoken sentences in plain words ("x squared", never "x^2"; no symbols, no markdown). It should explain what the slide shows.
- Slide text must be short (a line fits about 40 characters). Write math with unicode: x², √, ×, ÷, ½, π, ∞, ∫, ≤, ≥, ≠, →, x₁. No LaTeX.
- For a worked problem show every intermediate step and check the answer by substituting it back. Use "graph" whenever a function or its shape matters.
- Valid JSON only: double quotes, no comments, no trailing commas.

EXAMPLE (format only; yours should be richer):
\`\`\`json
{ "title": "Solving 2x + 3 = 11", "scenes": [
  { "type": "title", "heading": "Solving 2x + 3 = 11", "subtitle": "A linear equation, step by step", "narration": "Let's solve the equation two x plus three equals eleven." },
  { "type": "steps", "heading": "Isolate x", "lines": [ { "text": "2x + 3 = 11" }, { "text": "2x = 8", "note": "subtract 3 from both sides" }, { "text": "x = 4", "note": "divide both sides by 2" } ], "narration": "First subtract three from both sides, which leaves two x equals eight. Then divide both sides by two." },
  { "type": "steps", "heading": "Check", "lines": [ { "text": "2(4) + 3 = 11 ✓", "note": "substitute x = 4 back in" } ], "narration": "To check, put four back in. Two times four plus three is eleven, so it works." },
  { "type": "answer", "text": "x = 4", "narration": "So x equals four." }
] }
\`\`\``;

/** Writes (or, given the previous reply and its error, repairs) the scene spec for the request. Returns the raw reply. */
export async function runVideoAgent(messages: Msg[], context: string, previous?: { reply: string; error: string }, signal?: AbortSignal) {
  const msgs: BaseMessage[] = [
    new SystemMessage(videoPrompt + context),
    ...toMessages(messages.slice(-6)),
  ];
  if (previous) {
    msgs.push(
      new AIMessage(previous.reply),
      new HumanMessage(`That spec failed with:\n${previous.error}\n\nFix it and reply with the complete corrected JSON in one json code block.`),
    );
  }
  const out = await createModel("video", 0.2, { numCtx: 12288 }).invoke(msgs, { signal });
  return typeof out.content === "string" ? out.content : "";
}
