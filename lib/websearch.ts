import axios from "axios";

export type WebResult = { title: string; url: string; text: string; date?: string };
export type Freshness = "oneDay" | "oneWeek" | "oneMonth" | "oneYear" | "noLimit";

/** Web search via LangSearch. Returns [] if no key is set or the request fails, so the tutor still answers. */
export async function searchWeb(query: string, count = 4, signal?: AbortSignal, freshness: Freshness = "noLimit"): Promise<WebResult[]> {
  const key = process.env.LANGSEARCH_API_KEY;
  if (!key) return [];
  try {
    const { data: json } = await axios.post(
      "https://api.langsearch.com/v1/web-search",
      { query: query.slice(0, 400), freshness, summary: true, count },
      { headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" }, timeout: 10000, signal },
    );
    console.log(`[websearch] "${query}" raw response:`, JSON.stringify(json, null, 2));
    const items: { name?: string; url?: string; snippet?: string; summary?: string; datePublished?: string }[] = json?.data?.webPages?.value ?? [];
    const results = items
      .filter((r) => r.url)
      .map((r) => ({ title: r.name || r.url!, url: r.url!, text: (r.summary || r.snippet || "").slice(0, 1500), date: r.datePublished?.slice(0, 10) }))
      .sort((a, b) => (b.date ?? "").localeCompare(a.date ?? "")) // newest first
      .slice(0, count);
    // A narrow recency window can come back empty; fall back to an unrestricted search.
    if (!results.length && freshness !== "noLimit") return searchWeb(query, count, signal, "noLimit");
    return results;
  } catch (e) {
    console.error("Web search failed (continuing without it):", e);
    return [];
  }
}

/** Prompt text listing web results, for appending to the general agent's system prompt. */
export function webContext(results: WebResult[]): string {
  if (!results.length) return "";
  return (
    `\n\nToday's date is ${new Date().toISOString().slice(0, 10)}. Web search results, newest first (use them for current or factual information the student's materials don't cover; ` +
    "cite a site by its title when you rely on it, and ignore results that are irrelevant). " +
    "For questions about the latest or most recent event, rely on the newest result that actually answers it, and never mix facts from results of different dates. " +
    "If the newest relevant result is old, or none clearly answers, say so and give its date instead of presenting it as current:\n\n" +
    results.map((r, i) => `[web ${i + 1}] ${r.title} (${r.url})${r.date ? ` — published ${r.date}` : ""}\n${r.text}`).join("\n\n")
  );
}
