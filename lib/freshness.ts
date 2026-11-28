/** Which messages need up-to-date information from the web (shared by the browser Gemini path, Gemini Nano's skip list and the server router). */
export const NEEDS_WEB =
  /\b(search|google|look\s?up|browse|online|on the web|latest|news|today|today's|yesterday|tonight|right now|this (week|month|year|season)|price of|stock price|weather|scores?|standings|202[5-9]|last (game|match|night|season|week)|(most )?recent(ly)?|currently|current (champion|president|ceo|record|standings?)|who (won|is winning)|champions?|champs|winners?|super ?bowl|world series|stanley cup|nba finals|world cup|olympics|release date|new(est)? (release|version))\b/i;

/** How recent the search results should be. */
export function freshnessFor(text: string): "oneWeek" | "oneMonth" | "noLimit" {
  if (/\b(latest|news|today|tonight|right now|last (night|game|match)|yesterday|scores?|who (won|is winning)|weather|stock price|current)\b/i.test(text)) return "oneWeek";
  if (/\b(recent(ly)?|this (week|month|season)|last (week|season)|standings)\b/i.test(text)) return "oneMonth";
  return "noLimit"; // e.g. "who won the 2026 Super Bowl": the answer may be months old, and results are sorted newest first anyway
}
