import { tavily } from "@tavily/core";

export type WebResult = { title: string; url: string; text: string; date?: string };
export type Freshness = "oneDay" | "oneWeek" | "oneMonth" | "oneYear" | "noLimit";

/** Tavily's time window for each freshness level (undefined = no limit). */
const TIME_RANGE = { oneDay: "day", oneWeek: "week", oneMonth: "month", oneYear: "year", noLimit: undefined } as const;

/** Rejects when the caller aborts (the Tavily SDK has no AbortSignal option, so the Stop button is wired up here). */
const abortable = <T>(p: Promise<T>, signal?: AbortSignal): Promise<T> =>
  !signal ? p : new Promise<T>((resolve, reject) => {
    if (signal.aborted) return reject(signal.reason ?? new Error("Aborted"));
    signal.addEventListener("abort", () => reject(signal.reason ?? new Error("Aborted")), { once: true });
    p.then(resolve, reject);
  });

/** Web search via Tavily (TAVILY_API_KEY). Returns [] if no key is set or the request fails, so the tutor still answers. */
export async function searchWeb(query: string, count = 4, signal?: AbortSignal, freshness: Freshness = "noLimit"): Promise<WebResult[]> {
  const apiKey = process.env.TAVILY_API_KEY;
  if (!apiKey) return [];
  try {
    const timeRange = TIME_RANGE[freshness];
    const res = await abortable(
      tavily({ apiKey }).search(query.slice(0, 400), {
        maxResults: count,
        searchDepth: "basic",
        // Time-sensitive questions (news, scores) work best on Tavily's news index, which also returns publish dates.
        topic: freshness === "oneDay" || freshness === "oneWeek" ? "news" : "general",
        ...(timeRange ? { timeRange } : {}),
        timeout: 10, // seconds
      }),
      signal,
    );
    const results = (res.results ?? [])
      .filter((r) => r.url)
      .map((r) => ({ title: r.title || r.url, url: r.url, text: (r.content || "").slice(0, 1500), date: r.publishedDate ? new Date(r.publishedDate).toISOString().slice(0, 10) : undefined }))
      .sort((a, b) => (b.date ?? "").localeCompare(a.date ?? "")) // newest first
      .slice(0, count);
    // A narrow recency window can come back empty; fall back to an unrestricted search.
    if (!results.length && freshness !== "noLimit") return searchWeb(query, count, signal, "noLimit");
    return results;
  } catch (e) {
    if (signal?.aborted) return [];
    console.error("Web search failed (continuing without it):", (e as Error)?.message ?? e);
    return [];
  }
}

const host = (url: string) => { try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return url; } };

/** Prompt text listing web results, for appending to the system prompt. Written so the model answers like a good research assistant, not a snippet reader. */
export function webContext(results: WebResult[]): string {
  if (!results.length) return "";
  const today = new Date().toISOString().slice(0, 10);
  return (
    `\n\n## Live web search results (today is ${today})\n` +
    "You searched the web for this question. Use the results below to answer it.\n\n" +
    "How to answer from them:\n" +
    "- Lead with the direct answer in one sentence (who, what, the score or number, and the date).\n" +
    "- Then add the few details that make it useful, drawn from the results: for sports the opponent, final score, venue, standout players and what it means for standings or the next game; for news the key facts and why they matter; for facts or prices the exact figure and its date. Skip a detail rather than guess it.\n" +
    "- Combine results that agree. If they disagree, or you can only find part of the answer, say exactly what is confirmed and what is not.\n" +
    "- Name the date of the event. If the newest relevant result is old, or none clearly answers, say so instead of presenting it as current. Never mix facts from results of different dates.\n" +
    "- Cite sources inline as Markdown links using the site name, like ([ESPN](https://...)). Never write markers such as [web 1] or [Source 2], and never cite a result you did not use. Ignore irrelevant results.\n" +
    "- Write it as a short, well-organized answer: a lead sentence, then 2-5 bullets or a short paragraph. Do not end with a question about why the student is asking, and do not add filler.\n\n" +
    results.map((r, i) => `Result ${i + 1}: ${r.title} (${host(r.url)})${r.date ? `, published ${r.date}` : ""}\nURL: ${r.url}\n${r.text}`).join("\n\n")
  );
}
