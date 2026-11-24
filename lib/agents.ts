import { AIMessage, HumanMessage, SystemMessage, type BaseMessage } from "@langchain/core/messages";
import { z } from "zod";
import { createModel } from "@/lib/ollama";
import { retrieve } from "@/lib/rag";

export type Msg = { role: "user" | "ai"; text: string; images?: string[] }; // images: data URLs
export type Flashcard = { q: string; a: string; source?: string };
export type FlashcardSet = { title: string; cards: Flashcard[] };
export type QuizQuestion = { question: string; options: string[]; answerIndex: number; explanation: string; source?: string };
export type Quiz = { title: string; questions: QuizQuestion[] };
export type StudyGuide = { title: string; content: string; sources: string[] };
export type Route = "general" | "flashcards" | "quiz" | "guide";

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
  agent: z.enum(["general", "flashcards", "quiz", "guide"]).describe("Which agent should handle the latest user message"),
  searchMaterials: z
    .boolean()
    .describe(
      "true if answering could benefit from the student's uploaded course materials (subject-matter questions, anything about their notes, lectures or files). " +
        "false for greetings, thanks, small talk, questions about the app or the conversation itself, and general study-planning or advice.",
    ),
});

/** Decides which specialist agent handles the latest message. Falls back to the general agent on any failure. */
export async function orchestrate(messages: Msg[]): Promise<{ agent: Route; searchMaterials: boolean }> {
  try {
    const router = createModel("router", 0).withStructuredOutput(routeSchema);
    const out = await router.invoke([
      new SystemMessage(
        "You are the orchestrator of a study app. Choose an agent for the student's latest message.\n" +
          '- "flashcards": the student asks to create, make, generate or build flashcards / a flashcard set / study cards.\n' +
          '- "quiz": the student asks to create, make, generate or build a practice quiz / practice test / multiple-choice questions.\n' +
          '- "guide": the student asks to create, make, write or generate a study guide / study notes / summary / cheat sheet / outline.\n' +
          '- "general": everything else (explanations, questions, homework help, study plans).',
      ),
      ...toMessages(messages.slice(-4)),
    ]);
    return out;
  } catch (e) {
    console.error("Orchestrator failed, using general agent:", e);
    return { agent: "general", searchMaterials: true };
  }
}

// ── General agent ────────────────────────────────────────────────────────────
const GENERAL_PROMPT =
  "You are StudyOS, a friendly, concise AI tutor helping a college student study. Explain clearly, use examples, and ask a short follow-up question when helpful. Format replies in Markdown: **bold** for key terms, short bullet or numbered lists for steps and points, and no headings unless the answer is long.";

const VOICE_PROMPT =
  "\n\nThe student is talking to you by voice and your reply will be read aloud. Answer conversationally in 1-3 short sentences. Use plain spoken language only: no Markdown, lists, symbols, or file citations.";

export async function streamGeneralAgent(messages: Msg[], context: string, signal?: AbortSignal, voice = false) {
  return createModel("general").stream([new SystemMessage(GENERAL_PROMPT + (voice ? VOICE_PROMPT : "") + context), ...toMessages(messages.slice(-20))], { signal });
}

// ── Vision agent: questions about images the student uploaded in the chat ──
const VISION_PROMPT =
  "You are StudyOS, a friendly AI tutor helping a college student study. The student shares images (notes, slides, diagrams, problems, textbook pages) and asks about them. " +
  "Read the image carefully, transcribe relevant text or equations when useful, and answer clearly. Later messages may refer back to an earlier image: keep using it. " +
  "If something in the image is unreadable, say so instead of guessing. Format replies in Markdown.";

export async function streamVisionAgent(messages: Msg[], signal?: AbortSignal) {
  return createModel("vision", 0.3, { numCtx: 8192 }).stream([new SystemMessage(VISION_PROMPT), ...toMessages(messages.slice(-12))], { signal });
}

// ── Flashcard agent ──────────────────────────────────────────────────────────
/** Number of material chunks the flashcard agent gets (more than chat, since a whole set needs breadth). */
export const FLASHCARD_CONTEXT_CHUNKS = 10;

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

const FLASHCARD_TEMPLATE = `You create study flashcards from the student's own uploaded materials.

CARD TEMPLATE (every card):
  Front:  one specific question that makes sense on its own (never say "the document" or "this text").
  Back:   the answer in 1-2 sentences, with the key term, formula or value stated explicitly.
  Source: the file name the fact came from (shown in the excerpts as "(file name)"), or "general knowledge".

RULES:
- Make 6-10 cards unless the student asks for a number (max 15).
- Build the cards from the excerpts below. Only use facts the excerpts support; do not invent details.
- If the excerpts do not cover the request, make cards from general knowledge and set Source to "general knowledge".
- Cover different kinds of knowledge: definitions, formulas/rules, how/why questions, comparisons, and worked examples.
- One idea per card. No duplicate or near-duplicate cards.
- The set title is the topic, not a question.`;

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

/** Plain-text rendering of a set for the chat window. */
export function formatSet(set: FlashcardSet) {
  return (
    `I made a flashcard set: ${set.title} (${set.cards.length} cards)\n\n` +
    set.cards.map((c, i) => `${i + 1}. Q: ${c.q}\n    A: ${c.a}${c.source ? `\n    (${c.source})` : ""}`).join("\n\n")
  );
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
    .min(3)
    .max(15),
});

const QUIZ_TEMPLATE = `You create practice quizzes from the student's own uploaded materials.

QUESTION TEMPLATE (every question):
  Question:    a specific multiple-choice question that makes sense on its own (never say "the document" or "this text").
  Options:     exactly 4 choices; exactly one is correct; the wrong ones are plausible, not silly or obviously absurd.
  Answer:      the index (0-3) of the correct option. Spread correct answers across positions.
  Explanation: 1-2 sentences on why the answer is correct.
  Source:      the file name the question came from (shown in the excerpts as "(file name)"), or "general knowledge".

RULES:
- Make 5-8 questions unless the student asks for a number (max 15).
- Build questions from the excerpts below. Only use facts the excerpts support; do not invent details.
- If the excerpts do not cover the request, write questions from general knowledge and set Source to "general knowledge".
- Mix recall, understanding and application questions. No duplicate or near-duplicate questions.
- The quiz title is the topic, not a question.`;

export async function runQuizAgent(request: string, context: string): Promise<Quiz> {
  const agent = createModel("quiz", 0.3).withStructuredOutput(quizSchema);
  const out = await agent.invoke([
    new SystemMessage(QUIZ_TEMPLATE + (context || "\n\n(No relevant excerpts were found in the student's materials.)")),
    new HumanMessage(`Student request: ${request}`),
  ]);
  return {
    title: out.title.trim() || "Practice Quiz",
    questions: out.questions.map((q) => ({
      question: q.question.trim(),
      options: q.options.map((o) => o.trim()),
      answerIndex: q.answerIndex,
      explanation: q.explanation.trim(),
      source: (q.source.match(/^.*?\.(pdf|txt|md)\b/i)?.[0] ?? q.source).trim() || undefined,
    })),
  };
}

/** Plain-text rendering of a quiz for the chat window (answer key at the end). */
export function formatQuiz(quiz: Quiz) {
  const L = "ABCD";
  return (
    `I made a practice quiz: ${quiz.title} (${quiz.questions.length} questions)\n\n` +
    quiz.questions.map((q, i) => `${i + 1}. ${q.question}\n` + q.options.map((o, j) => `    ${L[j]}. ${o}`).join("\n")).join("\n\n") +
    "\n\nAnswer key: " + quiz.questions.map((q, i) => `${i + 1}${L[q.answerIndex]}`).join(", ")
  );
}

// ── Study guide agent ────────────────────────────────────────────────────────
/** Study guides need broad coverage, so the agent gets more excerpts than chat. */
export const GUIDE_CONTEXT_CHUNKS = 20;

const GUIDE_TEMPLATE = `You write one complete, continuous study guide from the student's own uploaded materials.

OUTPUT FORMAT (plain text only; use exactly these markers, no bold, no asterisks, no backticks, no markdown tables):
Line 1:  TITLE: <short topic name, not a question>
Then the guide itself:
  - 1-2 paragraphs of overview: what the topic is and why it matters.
  - Then as many sections as the material needs to be covered thoroughly (there is no length limit). Each section starts with a line "## Section title", then one or two short explanatory sentences,
    then bullet lines that each start with "- " and state one complete study point (include key formulas, values, rules, examples).
  - A section "## Key terms" with bullets in the form "- Term: one-sentence definition".
  - A final section "## Test yourself" with open-ended self-check questions as bullets (no answers); as many as needed to cover the guide.
  - Separate paragraphs and sections with a blank line.

EXAMPLE OF THE SHAPE (content is only illustrative):
TITLE: Photosynthesis

Photosynthesis is how plants turn light into chemical energy. It underpins nearly every food chain.

## Light reactions
They happen in the thylakoid membranes and capture light energy.
- Chlorophyll absorbs light and splits water, releasing oxygen.
- The energy is stored as ATP and NADPH.

## Key terms
- Chlorophyll: the pigment that absorbs light for photosynthesis.

## Test yourself
- Why do the light reactions need water?

RULES:
- It must read as a single flowing guide someone could study from start to finish, ordered so earlier ideas support later ones.
- Build it from the excerpts below. Only use facts the excerpts support; do not invent details.
- If the excerpts do not cover the request, write from general knowledge.
- Be complete: cover every important idea in the excerpts, with as much length as that takes. Do not pad, and do not repeat yourself between sections.`;

/** Normalizes model output into the guide's plain-text format (## headings, "- " bullets, no inline markdown). */
function cleanGuide(text: string) {
  return text
    .replace(/\r/g, "")
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .split("\n")
    .map((l) => l.replace(/^\s*#{1,6}\s+/, "## ").replace(/^\s*[*•]\s+/, "- ").replace(/^\s*\d+[.)]\s+/, "- "))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** File names of the excerpts the model was given (they appear as "[n] (file name)" in the context). */
export function sourcesFromContext(context: string) {
  return [...new Set([...context.matchAll(/^\[\d+\] \((.+)\)$/gm)].map((m) => m[1]))];
}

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

/** Plain-text rendering of a guide for the chat window. */
export function formatGuide(g: StudyGuide) {
  return `I made a study guide: ${g.title}\n\n${g.content}` + (g.sources.length ? `\n\nSources: ${g.sources.join(", ")}` : "");
}
