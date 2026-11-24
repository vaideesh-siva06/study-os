import { promises as fs } from "fs";
import path from "path";
import { OllamaEmbeddings } from "@langchain/ollama";
import { RecursiveCharacterTextSplitter } from "@langchain/textsplitters";
import { extractText, getDocumentProxy } from "unpdf";
import * as lancedb from "@lancedb/lancedb";
import type { Material } from "@/lib/materials";

/**
 * Local RAG: extract text -> chunk -> embed with Ollama -> store in an embedded LanceDB table
 * at storage/lancedb (no server needed). Searches are filtered per user in the query itself.
 */
const DB_DIR = path.join(process.cwd(), "storage", "lancedb");
const TABLE = "chunks";
const TOP_K = 4;
const MIN_SCORE = 0.3; // cosine similarity; below this a chunk isn't considered relevant

type Row = { id: string; ownerId: string; materialId: string; source: string; text: string; vector: number[] };

const sql = (v: string) => `'${v.replace(/'/g, "''")}'`;

async function openTable(create?: Row[]) {
  await fs.mkdir(DB_DIR, { recursive: true });
  const db = await lancedb.connect(DB_DIR);
  if ((await db.tableNames()).includes(TABLE)) return db.openTable(TABLE);
  return create ? db.createTable(TABLE, create) : null;
}

const embeddings = () =>
  new OllamaEmbeddings({
    model: process.env.OLLAMA_EMBED_MODEL || "embeddinggemma",
    baseUrl: process.env.OLLAMA_BASE_URL || "http://localhost:11434",
  });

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

/** Index one uploaded material. Returns the number of chunks stored (0 if nothing extractable). */
export async function indexMaterial(m: Material, buf: Buffer): Promise<number> {
  if (!isIndexable(m)) return 0;
  const text = (await extract(m, buf)).replace(/\s+\n/g, "\n").trim();
  if (!text) return 0;

  const pieces = await splitter.splitText(text);
  const vectors: number[][] = [];
  for (let i = 0; i < pieces.length; i += 16) {
    vectors.push(...(await embeddings().embedDocuments(pieces.slice(i, i + 16))));
  }
  const rows: Row[] = pieces.map((t, i) => ({
    id: `${m.id}:${i}`,
    ownerId: m.ownerId,
    materialId: m.id,
    source: m.name,
    text: t,
    vector: vectors[i],
  }));
  const table = await openTable(rows);
  if (table && (await table.countRows(`materialId = ${sql(m.id)}`)) === 0) await table.add(rows);
  return pieces.length;
}

export async function removeIndex(id: string) {
  const table = await openTable();
  await table?.delete(`materialId = ${sql(id)}`);
}

export async function removeUserIndex(ownerId: string) {
  const table = await openTable();
  await table?.delete(`ownerId = ${sql(ownerId)}`);
}

export type Retrieved = { source: string; text: string; score: number };

/** Find the chunks from this user's materials most relevant to the question. */
export async function retrieve(ownerId: string, question: string, k = TOP_K, materialIds?: string[], minScore = MIN_SCORE): Promise<Retrieved[]> {
  const table = await openTable();
  if (!table) return [];
  const q = await embeddings().embedQuery(question);
  const rows = await table
    .vectorSearch(q)
    .distanceType("cosine")
    .where(`ownerId = ${sql(ownerId)}` + (materialIds ? ` AND materialId IN (${materialIds.map(sql).join(", ") || "''"})` : ""))
    .limit(k)
    .toArray();
  return rows
    .map((r) => ({ source: r.source as string, text: r.text as string, score: 1 - (r._distance as number) }))
    .filter((r) => r.score >= minScore);
}
