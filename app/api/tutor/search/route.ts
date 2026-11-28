import { NextRequest, NextResponse } from "next/server";
import { getUid } from "@/lib/materials";
import { searchWeb, webContext } from "@/lib/websearch";
import { freshnessFor } from "@/lib/freshness";

/** Web search for the browser's Gemini path (the LangSearch key stays on the server). Body: { query } -> { context, titles } */
export async function POST(req: NextRequest) {
  const uid = await getUid(req);
  if (!uid) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { query } = (await req.json()) as { query?: string };
  if (!query?.trim()) return NextResponse.json({ error: "No query" }, { status: 400 });
  const results = await searchWeb(query, 5, req.signal, freshnessFor(query));
  return NextResponse.json({ context: webContext(results), titles: results.map((r) => r.title) });
}
