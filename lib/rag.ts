import { OllamaEmbeddings } from "@langchain/ollama";
import { llmProvider } from "@/lib/llm";
import { RecursiveCharacterTextSplitter } from "@langchain/textsplitters";
import { extractText, getDocumentProxy } from "unpdf";
import type { Material } from "@/lib/materials";
import { supabaseAdmin } from "@/lib/storage";

/**
 * RAG: extract text -> chunk -> embed -> store in Supabase Postgres with pgvector (table document_chunks, see supabase/schema.sql).
 * Searches are filtered per user (user_id) inside the SQL function match_document_chunks.
 *
 * Embeddings come from Gemini (GEMINI_API_KEY, model GEMINI_EMBED_MODEL). Production uses Gemini only; Ollama is a local-dev backup (see llmProvider).
 * Vectors from different models can't be compared, so every row records which model made it (metadata.provider); a search embeds the
 * question with each model that has rows for the user and merges the results. Both default to 768 dimensions, matching the column.
 */
const TOP_K = 4;

const TABLE = "document_chunks";

// ── Embedding providers ──────────────────────────────────────────────────────
type Provider = {
  id: "gemini" | "ollama";
  tag: string; // stored in metadata.provider: identifies the embedding model and size
  minScore: number; // cosine similarity below which a chunk isn't considered relevant (scales differ between models)
  embedDocuments(texts: string[]): Promise<number[][]>;
  embedQuery(text: string): Promise<number[]>;
};

const GEMINI_MODEL = process.env.GEMINI_EMBED_MODEL || "gemini-embedding-001";
const GEMINI_DIMS = Number(process.env.GEMINI_EMBED_DIMENSIONS) || 768; // the model supports shorter vectors; 768 keeps the index small

async function geminiEmbed(texts: string[], taskType: "RETRIEVAL_DOCUMENT" | "RETRIEVAL_QUERY"): Promise<number[][]> {
  const out: number[][] = [];
  for (let i = 0; i < texts.length; i += 100) {
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:batchEmbedContents`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": process.env.GEMINI_API_KEY! },
      body: JSON.stringify({
        requests: texts.slice(i, i + 100).map((text) => ({ model: `models/${GEMINI_MODEL}`, content: { parts: [{ text }] }, taskType, outputDimensionality: GEMINI_DIMS })),
      }),
      signal: AbortSignal.timeout(30_000),
    });
    if (!res.ok) throw new Error(`Gemini embeddings failed (${res.status}): ${(await res.text()).slice(0, 200)}`);
    const json = (await res.json()) as { embeddings?: { values: number[] }[] };
    if (!json.embeddings?.length) throw new Error("Gemini embeddings returned nothing");
    out.push(...json.embeddings.map((e) => e.values));
  }
  return out;
}

const geminiProvider = (): Provider => ({
  id: "gemini",
  tag: `gemini:${GEMINI_MODEL}:${GEMINI_DIMS}`,
  minScore: Number(process.env.GEMINI_MIN_SCORE) || 0.55,
  embedDocuments: (t) => geminiEmbed(t, "RETRIEVAL_DOCUMENT"),
  embedQuery: async (t) => (await geminiEmbed([t], "RETRIEVAL_QUERY"))[0],
});

const ollamaProvider = (): Provider => {
  const e = new OllamaEmbeddings({ model: process.env.OLLAMA_EMBED_MODEL || "embeddinggemma", baseUrl: process.env.OLLAMA_BASE_URL || "http://localhost:11434" });
  return { id: "ollama", tag: `ollama:${process.env.OLLAMA_EMBED_MODEL || "embeddinggemma"}`, minScore: 0.3, embedDocuments: (t) => e.embedDocuments(t), embedQuery: (t) => e.embedQuery(t) };
};

/** Providers in order of preference: Gemini when an API key is set, then Ollama (local dev only: llmProvider() is always "gemini" in production). */
const providers = (): Provider[] => [...(process.env.GEMINI_API_KEY ? [geminiProvider()] : []), ...(llmProvider() === "ollama" ? [ollamaProvider()] : [])];

const NO_KEY = "GEMINI_API_KEY is not set, so uploaded files can't be embedded for search (npx wrangler secret put GEMINI_API_KEY).";

const splitter = new RecursiveCharacterTextSplitter({ chunkSize: 1000, chunkOverlap: 150 });

export function isIndexable(m: Pick<Material, "type" | "name">) {
  return m.type === "application/pdf" || m.type.startsWith("text/") || /\.(md|txt)$/i.test(m.name);
}

async function extract(m: Material, buf: Buffer): Promise<string> {
  if (m.type === "application/pdf") {
    const pdf = await getDocumentProxy(new Uint8Array(buf));
    const { text } = await extractText(pdf, { mergePages: true });
    return text;
  }
  return buf.toString("utf8");
}

/** Index one uploaded material with the first embedding provider that works. Returns the number of chunks stored (0 if nothing extractable). */
export async function indexMaterial(m: Material, buf: Buffer, only?: Provider["id"]): Promise<number> {
  if (!isIndexable(m)) return 0;
  const text = (await extract(m, buf)).replace(/\s+\n/g, "\n").trim();
  if (!text) return 0;
  const pieces = await splitter.splitText(text);

  let lastError: unknown = new Error(process.env.GEMINI_API_KEY ? "No embedding provider available" : NO_KEY);
  for (const p of providers().filter((p) => !only || p.id === only)) {
    try {
      const vectors: number[][] = [];
      for (let i = 0; i < pieces.length; i += 16) vectors.push(...(await p.embedDocuments(pieces.slice(i, i + 16))));
      const db = supabaseAdmin();
      const { count, error: countError } = await db.from(TABLE).select("id", { count: "exact", head: true }).eq("material_id", m.id).eq("metadata->>provider", p.tag);
      if (countError) throw new Error(countError.message);
      if (count) return pieces.length; // already indexed with this model
      const rows = pieces.map((t, i) => ({ user_id: m.ownerId, material_id: m.id, content: t, embedding: vectors[i], metadata: { source: m.name, provider: p.tag, chunk: i } }));
      for (let i = 0; i < rows.length; i += 100) {
        const { error } = await db.from(TABLE).insert(rows.slice(i, i + 100));
        if (error) throw new Error(error.message);
      }
      return pieces.length;
    } catch (e) {
      console.warn(`[rag] indexing ${m.name} with ${p.id} failed${providers().length > 1 ? ", trying the next provider" : ""}:`, (e as Error).message);
      lastError = e;
    }
  }
  throw lastError;
}

/** Deletes index rows (for every embedding model) matching a column. */
async function deleteWhere(column: "material_id" | "user_id", value: string) {
  const { error } = await supabaseAdmin().from(TABLE).delete().eq(column, value);
  if (error) throw new Error(`Couldn't remove index rows: ${error.message}`);
}

export const removeIndex = (id: string) => deleteWhere("material_id", id);
export async function removeIndexMany(ids: string[]) {
  if (!ids.length) return;
  const { error } = await supabaseAdmin().from(TABLE).delete().in("material_id", ids);
  if (error) throw new Error(`Couldn't remove index rows: ${error.message}`);
}
export const removeUserIndex = (ownerId: string) => deleteWhere("user_id", ownerId);

export type Retrieved = { source: string; text: string; score: number };

/** Find the chunks from this user's materials most relevant to the question. */
export async function retrieve(ownerId: string, question: string, k = TOP_K, materialIds?: string[], minScore?: number): Promise<Retrieved[]> {
  const db = supabaseAdmin();
  const hits: Retrieved[] = [];
  if (!providers().length) console.warn(`[rag] search skipped: ${NO_KEY}`);
  for (const p of providers()) {
    try {
      let count = db.from(TABLE).select("id", { count: "exact", head: true }).eq("user_id", ownerId).eq("metadata->>provider", p.tag);
      if (materialIds) count = count.in("material_id", materialIds);
      const { count: n } = await count;
      if (!n) continue; // nothing of this user's under this model: skip the embedding call
      const q = await p.embedQuery(question);
      const { data, error } = await db.rpc("match_document_chunks", { query_embedding: q, match_user: ownerId, match_provider: p.tag, match_count: k, match_material_ids: materialIds ?? null });
      if (error) throw new Error(error.message);
      const floor = minScore ?? p.minScore;
      hits.push(...(data as { source: string; content: string; similarity: number }[]).map((r) => ({ source: r.source, text: r.content, score: r.similarity })).filter((r) => r.score >= floor));
    } catch (e) {
      console.warn(`[rag] search with ${p.id} failed:`, (e as Error).message);
    }
  }
  return hits.sort((a, b) => b.score - a.score).slice(0, k);
}

/**
 * (Re)builds the search index for materials: Gemini (plus Ollama as a local-dev backup). Files already indexed are skipped.
 * Returns the chunk count for each file that worked, and the reason for each that didn't.
 */
export async function reindexMaterials(materials: Material[], read: (m: Material) => Promise<Buffer>) {
  const done: { id: string; chunks: number }[] = [];
  const failed: { id: string; name: string; error: string }[] = [];
  for (const m of materials.filter(isIndexable)) {
    try {
      done.push({ id: m.id, chunks: await indexMaterial(m, await read(m)) });
    } catch (e) {
      console.warn(`[rag] reindex of ${m.name} failed:`, (e as Error).message);
      failed.push({ id: m.id, name: m.name, error: (e as Error).message.slice(0, 300) });
    }
  }
  return { done, failed };
}
