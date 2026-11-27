/** Pure (client-safe) pieces of flashcard / quiz / study-guide generation, shared by the Ollama agents (lib/agents.ts) and cloud Gemini (lib/gemini.ts). */
export type Flashcard = { q: string; a: string; source?: string };
export type FlashcardSet = { title: string; cards: Flashcard[] };
export type QuizQuestion = { question: string; options: string[]; answerIndex: number; explanation: string; source?: string };
export type Quiz = { title: string; questions: QuizQuestion[] };
export type StudyGuide = { title: string; content: string; sources: string[] };

/** Number of material chunks the flashcard agent gets (more than chat, since a whole set needs breadth). */
export const FLASHCARD_CONTEXT_CHUNKS = 10;

export const FLASHCARD_TEMPLATE = `You create study flashcards from the student's own uploaded materials.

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

/** Plain-text rendering of a set for the chat window. */
export function formatSet(set: FlashcardSet) {
  return (
    `I made a flashcard set: ${set.title} (${set.cards.length} cards)\n\n` +
    set.cards.map((c, i) => `${i + 1}. Q: ${c.q}\n    A: ${c.a}${c.source ? `\n    (${c.source})` : ""}`).join("\n\n")
  );
}

export const QUIZ_MAX_QUESTIONS = 30;
export const QUIZ_DEFAULT_RANGE = "5-8";

const NUMBER_WORDS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30 };
const NOT_A_COUNT = /^(chapters?|ch|sections?|lectures?|weeks?|units?|parts?|pages?|pg|problems?|questions?|slides?|modules?|lessons?|exercises?|hw|homework|exam|test|quiz|number|no|#)$/i;

/** How many questions the student asked for ("10 questions", "a twelve-question quiz", "quiz of 20"), or null. Capped at QUIZ_MAX_QUESTIONS. */
export function requestedQuestionCount(request: string): number | null {
  const num = "(\\d{1,3}|" + Object.keys(NUMBER_WORDS).join("|") + ")";
  const filler = "(?:(?:multiple[- ]choice|practice|quiz|mcq|short|hard|easy|different|more|extra|new)[- ]+)*";
  const patterns = [
    new RegExp(`\\b${num}[- ]+${filler}(?:questions?|qs?|mcqs?)\\b`, "gi"), // "10 questions", "a 10-question quiz", "ten multiple choice questions"
    new RegExp(`\\b(?:quiz|test)\\s+(?:with|of|containing|that has|having|has)\\s+${num}\\b`, "gi"), // "quiz with 10"
    new RegExp(`\\b(?:make|give|create|write|generate|build)(?:\\s+me)?(?:\\s+a)?\\s+${num}[- ]+(?:question|q)\\b`, "gi"),
  ];
  for (const re of patterns) {
    for (const m of request.matchAll(re)) {
      const before = request.slice(0, m.index).trimEnd().split(/\s+/).pop() ?? "";
      if (NOT_A_COUNT.test(before)) continue; // "chapter 5 questions" is a chapter, not a count
      const raw = m[1].toLowerCase();
      const n = /^\d+$/.test(raw) ? Number(raw) : NUMBER_WORDS[raw];
      if (n >= 1) return Math.min(n, QUIZ_MAX_QUESTIONS);
    }
  }
  return null;
}

export const QUIZ_TEMPLATE = `You create practice quizzes from the student's own uploaded materials.

QUESTION TEMPLATE (every question):
  Question:    a specific multiple-choice question that makes sense on its own (never say "the document" or "this text").
  Options:     exactly 4 choices; exactly one is correct; the wrong ones are plausible, not silly or obviously absurd.
  Answer:      the index (0-3) of the correct option. Spread correct answers across positions.
  Explanation: 1-2 sentences on why the answer is correct.
  Source:      the file name the question came from (shown in the excerpts as "(file name)"), or "general knowledge".

RULES:
- QUESTION COUNT: {COUNT_RULE}
- Build questions from the excerpts below. Only use facts the excerpts support; do not invent details.
- If the excerpts do not cover the request, write questions from general knowledge and set Source to "general knowledge".
- Mix recall, understanding and application questions. No duplicate or near-duplicate questions.
- The quiz title is the topic, not a question.`;

/** Plain-text rendering of a quiz for the chat window (answer key at the end). */
export function formatQuiz(quiz: Quiz) {
  const L = "ABCD";
  return (
    `I made a practice quiz: ${quiz.title} (${quiz.questions.length} questions)\n\n` +
    quiz.questions.map((q, i) => `${i + 1}. ${q.question}\n` + q.options.map((o, j) => `    ${L[j]}. ${o}`).join("\n")).join("\n\n") +
    "\n\nAnswer key: " + quiz.questions.map((q, i) => `${i + 1}${L[q.answerIndex]}`).join(", ")
  );
}

/** Study guides need broad coverage, so the agent gets more excerpts than chat. */
export const GUIDE_CONTEXT_CHUNKS = 20;

export const GUIDE_TEMPLATE = `You write one complete, continuous study guide from the student's own uploaded materials.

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

/**
 * If the line is a code-fence marker, returns its language ("" for none); otherwise null. Accepts the proper triple backticks (```python)
 * and the variants small models produce: one or two backticks alone on a line, three apostrophes, or ~~~. A balanced inline-code
 * line such as `x` never matches because a marker line holds only the fence and an optional language word.
 */
export function fenceLang(line: string): string | null {
  const t = line.trim();
  let m = /^(?:`{3,}|'{3}|~{3,})\s*([\w+#-]*).*$/.exec(t);
  if (m) return m[1];
  m = /^`{1,2}\s*([\w+#-]*)$/.exec(t);
  return m ? m[1] : null;
}

/** Normalizes model output into the guide's plain-text format (## headings, "- " bullets, no inline markdown). */
export function cleanGuide(text: string, keepBold = false, keepCode = false) {
  if (keepCode) {
    // Fenced code blocks (``` ... ```) pass through untouched; everything else is cleaned line by line.
    const out: string[] = [];
    let inFence = false;
    for (const raw of text.replace(/\r/g, "").split("\n")) {
      const lang = fenceLang(raw);
      if (lang !== null) { out.push(inFence ? "```" : "```" + lang); inFence = !inFence; continue; } // normalized to a proper fence
      if (inFence) { out.push(raw); continue; }
      const l = raw.replace(/\*\*(.+?)\*\*/g, keepBold ? "**$1**" : "$1").replace(/`([^`]+)`/g, "$1")
        .replace(/^\s*#{1,6}\s+/, "## ").replace(/^\s*[*•]\s+/, "- ").replace(/^\s*\d+[.)]\s+/, "- ");
      if (!l.trim() && !out[out.length - 1]?.trim()) continue; // collapse blank runs
      out.push(l);
    }
    return out.join("\n").trim();
  }
  return text
    .replace(/\r/g, "")
    .replace(/\*\*(.+?)\*\*/g, keepBold ? "**$1**" : "$1")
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

/** Plain-text rendering of a guide for the chat window. */
export function formatGuide(g: StudyGuide) {
  return `I made a study guide: ${g.title}\n\n${g.content}` + (g.sources.length ? `\n\nSources: ${g.sources.join(", ")}` : "");
}


// ── Cloud Gemini helpers: intent detection and JSON parsing ──
export type StudyKind = "flashcards" | "quiz" | "guide";

/** Which study item the message asks to create, or null (needs an explicit creation verb, so "what are flashcards?" stays a chat question). */
export function studyKind(text: string): StudyKind | null {
  if (!/\b(make|create|generate|build|write|give me|produce|prepare|quiz me)\b/i.test(text)) return null;
  if (/\b(flash\s?cards?|study cards?|cue cards?|index cards?)\b/i.test(text)) return "flashcards";
  if (/\b(quiz|practice (test|exam)|multiple[- ]choice)\b/i.test(text)) return "quiz";
  if (/\b(study guide|study notes|cheat sheet|outline)\b/i.test(text)) return "guide";
  return null;
}

const fileOnly = (src: unknown) => {
  const s = String(src ?? "").trim();
  return (s.match(/^.*?\.(pdf|txt|md)\b/i)?.[0] ?? s).trim() || undefined;
};

/** Strips a ```json fence and parses; throws on invalid JSON. */
export const parseJson = (raw: string): unknown => JSON.parse(raw.trim().replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, ""));

export function parseFlashcards(raw: string): FlashcardSet {
  const o = parseJson(raw) as { title?: string; cards?: { question?: string; answer?: string; source?: string }[] };
  const cards = (o.cards ?? []).filter((c) => c.question?.trim() && c.answer?.trim()).slice(0, 15).map((c) => ({ q: c.question!.trim(), a: c.answer!.trim(), source: fileOnly(c.source) }));
  if (cards.length < 3) throw new Error("Too few flashcards");
  return { title: o.title?.trim() || "Flashcards", cards };
}

export function parseQuiz(raw: string, wanted: number | null): Quiz {
  const o = parseJson(raw) as { title?: string; questions?: { question?: string; options?: string[]; answerIndex?: number; explanation?: string; source?: string }[] };
  let questions: QuizQuestion[] = (o.questions ?? [])
    .filter((q) => q.question?.trim() && Array.isArray(q.options) && q.options.length === 4 && Number.isInteger(q.answerIndex) && q.answerIndex! >= 0 && q.answerIndex! <= 3)
    .map((q) => ({ question: q.question!.trim(), options: q.options!.map((x) => String(x).trim()), answerIndex: q.answerIndex!, explanation: String(q.explanation ?? "").trim(), source: fileOnly(q.source) }));
  if (wanted) questions = questions.slice(0, wanted);
  if (!questions.length) throw new Error("No valid quiz questions");
  return { title: o.title?.trim() || "Practice Quiz", questions };
}

export function parseGuide(raw: string, context: string): StudyGuide {
  const text = cleanGuide(raw);
  if ((text.match(/^##\s/gm) ?? []).length < 3) throw new Error("Guide is missing sections");
  const m = text.match(/^\s*TITLE:\s*(.+)$/im);
  const sources = sourcesFromContext(context);
  return {
    title: (m?.[1] ?? "Study Guide").replace(/^["']|["']$/g, "").trim() || "Study Guide",
    content: text.replace(/^\s*TITLE:.*$/im, "").trim(),
    sources: sources.length ? sources : ["general knowledge"],
  };
}

export const FLASHCARD_JSON = 'Respond with ONLY JSON: {"title": string, "cards": [{"question": string, "answer": string, "source": string}]} (3-15 cards).';
export const QUIZ_JSON = 'Respond with ONLY JSON: {"title": string, "questions": [{"question": string, "options": [4 strings, no letter prefixes], "answerIndex": 0-3, "explanation": string, "source": string}]}.';

// ── Editing an existing study guide with AI ──
export const GUIDE_EDIT_TEMPLATE = `You edit a student's existing study guide according to their instruction.

FORMAT (plain text, exactly the same as the guide you are given; no inline backticks, no markdown tables, no TITLE line):
  - Paragraphs are plain lines separated by blank lines.
  - A section starts with a line "## Section title".
  - Bullet points start with "- ".
  - Code goes in fenced blocks on their own lines: \`\`\`python, the code, then \`\`\`. When asked for code that shows results, include the output as comments (# prints ...) or a following "# Output:" comment block. Code inside a fence is never reformatted.
  - Bold is written **like this** (double asterisks around the words only). Use it only when the instruction asks for emphasis, and keep any bold already in the guide. No other asterisks.

RULES:
- Return the COMPLETE revised guide, not just the changed part, and nothing else (no commentary, no code fence).
- Apply the instruction and change as little else as possible: keep every line the instruction does not concern exactly as it is, in the same order.
- Keep the guide's structure and style. New content must be accurate; use the excerpts from the student's materials below when they help, otherwise your own knowledge.
- Do not remove the "## Key terms" or "## Test yourself" sections unless asked.`;

/** Removes one ```...``` fence wrapped around the whole reply (but not code blocks inside it). */
const stripOuterFence = (raw: string) => {
  const m = raw.trim().match(/^```(?:markdown|md|text)?\s*\n([\s\S]*?)\n```$/);
  return m && !/^```/m.test(m[1].replace(/```[\s\S]*?```/g, "")) ? m[1] : raw;
};

/** Parses a model's revised guide; throws if it lost the section structure the original had. */
export function parseEditedGuide(raw: string, original: string): string {
  const text = cleanGuide(stripOuterFence(raw), true, true).replace(/^\s*TITLE:.*$/im, "").trim();
  const heads = (t: string) => (t.match(/^##\s/gm) ?? []).length;
  if (!text) throw new Error("Empty edit");
  if (heads(original) >= 2 && heads(text) < Math.ceil(heads(original) / 2)) throw new Error("The edit lost the guide's sections");
  return text;
}
