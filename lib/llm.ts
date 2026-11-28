import { ChatOllama } from "@langchain/ollama";
import { ChatGoogleGenerativeAI } from "@langchain/google-genai";

/**
 * Which LLM backs the server-side agents (/api/tutor, /api/flashcards, /api/quizzes, /api/guides):
 *   "gemini"  Google Gemini through the Gemini API (GEMINI_API_KEY). ALWAYS used in production builds (NODE_ENV=production):
 *             LLM_PROVIDER is ignored there, so a deployed app never contacts Ollama.
 *   "ollama"  local Ollama models. The default for `npm run dev`; set LLM_PROVIDER=gemini in dev to use Gemini instead.
 *   GEMINI_MODEL          model for every role (defaults to NEXT_PUBLIC_GEMINI_MODEL, then gemini-4-hydrogen)
 *   GEMINI_ROUTER_MODEL   orchestrator + subject classifier (defaults to GEMINI_MODEL)
 */
export const llmProvider = (): "gemini" | "ollama" => {
  if (process.env.NODE_ENV === "production") return "gemini"; // production never uses Ollama, whatever LLM_PROVIDER says
  return process.env.LLM_PROVIDER === "gemini" ? "gemini" : "ollama";
};

const geminiModelName = (role: string) => {
  const base = process.env.GEMINI_MODEL || process.env.NEXT_PUBLIC_GEMINI_MODEL || "gemini-4-hydrogen";
  return role === "router" ? process.env.GEMINI_ROUTER_MODEL || base : base;
};

/**
 * Local Ollama chat models via LangChain, one per agent role. Configure in .env:
 *   OLLAMA_MODEL            general tutor agent (default gemma4:12b, a thinking model)
 *   OLLAMA_ROUTER_MODEL     orchestrator + subject classifier (default llama3.1:8b: classification needs speed, and it routed more accurately than gemma4:12b)
 *   OLLAMA_FLASHCARD_MODEL  flashcard agent (defaults to OLLAMA_MODEL)
 *   OLLAMA_QUIZ_MODEL       quiz agent (defaults to OLLAMA_MODEL)
 *   OLLAMA_GUIDE_MODEL      study guide agent (defaults to OLLAMA_MODEL)
 *   OLLAMA_VIDEO_MODEL      writes the JSON scene plans for explainer videos (defaults to OLLAMA_MODEL)
 *   OLLAMA_VISION_MODEL     answers questions about uploaded images (default qwen3-vl:8b)
 *   OLLAMA_MATH_MODEL       math tutor, a reasoning model (default deepseek-r1:latest)
 *   OLLAMA_SCIENCE_MODEL    physics/chemistry/biology tutor, a reasoning model (default deepseek-r1:latest)
 *   OLLAMA_CS_MODEL         computer science tutor (defaults to OLLAMA_MODEL)
 *   OLLAMA_HUMANITIES_MODEL writing/history/social science tutor (defaults to OLLAMA_MODEL)
 *   OLLAMA_ENGLISH_MODEL    English tutor: writing, grammar, literature, essays (defaults to OLLAMA_MODEL)
 *   OLLAMA_BASE_URL
 * Using different models per role makes Ollama swap models in memory, so the default is one for all.
 */
export type AgentRole = "general" | "router" | "flashcards" | "quiz" | "guide" | "vision" | "video" | "math" | "science" | "cs" | "humanities" | "english";

/** Roles whose model thinks out loud (<think> blocks) and so needs a bigger token budget and slower, careful decoding. */
export const REASONING_ROLES: AgentRole[] = ["math", "science"];

export function modelName(role: AgentRole): string {
  if (llmProvider() === "gemini") return geminiModelName(role);
  const base = process.env.OLLAMA_MODEL || "gemma4:12b";
  const model =
    role === "router" ? process.env.OLLAMA_ROUTER_MODEL || "llama3.1:8b"
    : role === "flashcards" ? process.env.OLLAMA_FLASHCARD_MODEL || base
    : role === "quiz" ? process.env.OLLAMA_QUIZ_MODEL || base
    : role === "guide" ? process.env.OLLAMA_GUIDE_MODEL || base
    : role === "video" ? process.env.OLLAMA_VIDEO_MODEL || base
    : role === "math" ? process.env.OLLAMA_MATH_MODEL || "deepseek-r1:latest"
    : role === "science" ? process.env.OLLAMA_SCIENCE_MODEL || "deepseek-r1:latest"
    : role === "cs" ? process.env.OLLAMA_CS_MODEL || base
    : role === "english" ? process.env.OLLAMA_ENGLISH_MODEL || base
    : role === "humanities" ? process.env.OLLAMA_HUMANITIES_MODEL || base
    : role === "vision" ? process.env.OLLAMA_VISION_MODEL || "qwen3-vl:8b"
    : base;
  return model;
}

export function createModel(role: AgentRole, temperature = 0.4, opts: { maxTokens?: number; numCtx?: number; think?: boolean } = {}) {
  const model = modelName(role);
  if (llmProvider() === "gemini") {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) throw new Error("GEMINI_API_KEY is not set (npx wrangler secret put GEMINI_API_KEY).");
    console.log(`[model] role=${role} model=${model} (Gemini)`);
    return new ChatGoogleGenerativeAI({ apiKey, model, temperature, ...(opts.maxTokens ? { maxOutputTokens: opts.maxTokens } : {}) });
  }
  // numCtx: Ollama's default context window is small; the agents pass several document excerpts plus
// instructions, and anything over the window is silently cut off (which drops the instructions first).
  // Thinking models reason before answering (slow to the first word). The router and the structured-output agents
  // only need speed and valid JSON, so they run with thinking off; everything else uses the model's default.
  const think = opts.think ?? (["router", "flashcards", "quiz", "guide"].includes(role) ? false : undefined);
  console.log(`[model] role=${role} model=${model} (Ollama)${think === undefined ? "" : ` think=${think}`}`);
  return new ChatOllama({ ...(think === undefined ? {} : { think }), model, baseUrl: process.env.OLLAMA_BASE_URL || "http://localhost:11434", temperature, numCtx: opts.numCtx ?? (REASONING_ROLES.includes(role) ? 12288 : 8192), ...(opts.maxTokens ? { numPredict: opts.maxTokens } : {}) });
}
