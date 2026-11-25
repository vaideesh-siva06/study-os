import axios from "axios";

export type WebResult = { title: string; url: string; text: string };

/** Web search via LangSearch. Returns [] if no key is set or the request fails, so the tutor still answers. */
export async function searchWeb(query: string, count = 4, signal?: AbortSignal): Promise<WebResult[]> {
  const key = process.env.LANGSEARCH_API_KEY;
  if (!key) return [];
  try {
    const { data: json } = await axios.post(
      "https://api.langsearch.com/v1/web-search",
      { query: query.slice(0, 400), freshness: "noLimit", summary: true, count },
      { headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" }, timeout: 10000, signal },
    );
    console.log(`[websearch] "${query}" raw response:`, JSON.stringify(json, null, 2));
    const items: { name?: string; url?: string; snippet?: string; summary?: string }[] = json?.data?.webPages?.value ?? [];
    return items
      .filter((r) => r.url)
      .slice(0, count)
      .map((r) => ({ title: r.name || r.url!, url: r.url!, text: (r.summary || r.snippet || "").slice(0, 1500) }));
  } catch (e) {
    console.error("Web search failed (continuing without it):", e);
    return [];
  }
}

/** Prompt text listing web results, for appending to the general agent's system prompt. */
export function webContext(results: WebResult[]): string {
  if (!results.length) return "";
  return (
    "\n\nWeb search results (use them for current or factual information the student's materials don't cover; " +
    "cite a site by its title when you rely on it, and ignore results that are irrelevant):\n\n" +
    results.map((r, i) => `[web ${i + 1}] ${r.title} (${r.url})\n${r.text}`).join("\n\n")
  );
}
