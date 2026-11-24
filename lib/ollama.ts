import { ChatOllama } from "@langchain/ollama";

/**
 * Local Ollama chat models via LangChain, one per agent role. Configure in .env:
 *   OLLAMA_MODEL            general tutor agent (default llama3.1:8b)
 *   OLLAMA_ROUTER_MODEL     orchestrator (defaults to OLLAMA_MODEL)
 *   OLLAMA_FLASHCARD_MODEL  flashcard agent (defaults to OLLAMA_MODEL)
 *   OLLAMA_QUIZ_MODEL       quiz agent (defaults to OLLAMA_MODEL)
 *   OLLAMA_GUIDE_MODEL      study guide agent (defaults to OLLAMA_MODEL)
 *   OLLAMA_VIDEO_MODEL      writes the JSON scene plans for explainer videos (defaults to OLLAMA_MODEL)
 *   OLLAMA_VISION_MODEL     answers questions about uploaded images (default qwen3-vl:8b)
 *   OLLAMA_BASE_URL
 * Using different models per role makes Ollama swap models in memory, so the default is one for all.
 */
export type AgentRole = "general" | "router" | "flashcards" | "quiz" | "guide" | "vision" | "video";

export function createModel(role: AgentRole, temperature = 0.4, opts: { maxTokens?: number; numCtx?: number } = {}) {
  const base = process.env.OLLAMA_MODEL || "llama3.1:8b";
  const model =
    role === "router" ? process.env.OLLAMA_ROUTER_MODEL || base
    : role === "flashcards" ? process.env.OLLAMA_FLASHCARD_MODEL || base
    : role === "quiz" ? process.env.OLLAMA_QUIZ_MODEL || base
    : role === "guide" ? process.env.OLLAMA_GUIDE_MODEL || base
    : role === "video" ? process.env.OLLAMA_VIDEO_MODEL || base
    : role === "vision" ? process.env.OLLAMA_VISION_MODEL || "qwen3-vl:8b"
    : base;
  // numCtx: Ollama's default context window is small; the agents pass several document excerpts plus
// instructions, and anything over the window is silently cut off (which drops the instructions first).
  return new ChatOllama({ model, baseUrl: process.env.OLLAMA_BASE_URL || "http://localhost:11434", temperature, numCtx: opts.numCtx ?? 8192, ...(opts.maxTokens ? { numPredict: opts.maxTokens } : {}) });
}
