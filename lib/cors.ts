import { NextRequest, NextResponse } from "next/server";

/**
 * CORS for /api/*. The app's own pages call the API same-origin, so they never need this; it exists for other origins you trust
 * (a separate front end, a staging site). Set ALLOWED_ORIGINS in .env to a comma-separated list of exact origins:
 *   ALLOWED_ORIGINS=https://studyos.example.com,https://staging.example.com
 * Unset (or empty) means no cross-origin access. Origins are matched exactly; "*" is deliberately not supported because
 * the API uses a login cookie (credentials), which browsers refuse to combine with a wildcard.
 */
const allowed = () =>
  (process.env.ALLOWED_ORIGINS ?? "")
    .split(",")
    .map((o) => o.trim().replace(/\/$/, ""))
    .filter(Boolean);

/** True when the browser is calling from the same host that served the page (also behind a proxy / Cloudflare). */
function sameOrigin(req: NextRequest, origin: string) {
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  try {
    return Boolean(host) && new URL(origin).host === host;
  } catch {
    return false;
  }
}

const HEADERS = {
  "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
  "Access-Control-Allow-Credentials": "true",
  "Access-Control-Max-Age": "86400",
};

/** Returns a response to send straight back (preflight, or a blocked cross-origin request), or null to continue. */
export function corsGate(req: NextRequest): NextResponse | null {
  const origin = req.headers.get("origin");
  if (!origin || sameOrigin(req, origin)) return null; // not a cross-origin browser request
  const ok = allowed().includes(origin);
  if (req.method === "OPTIONS") {
    return ok ? new NextResponse(null, { status: 204, headers: { ...HEADERS, "Access-Control-Allow-Origin": origin, Vary: "Origin" } }) : new NextResponse(null, { status: 403 });
  }
  return ok ? null : NextResponse.json({ error: "Origin not allowed" }, { status: 403 });
}

/** Adds the CORS headers to a normal API response for an allowed cross-origin caller. */
export function withCors(req: NextRequest, res: NextResponse): NextResponse {
  const origin = req.headers.get("origin");
  res.headers.append("Vary", "Origin");
  if (origin && allowed().includes(origin)) {
    res.headers.set("Access-Control-Allow-Origin", origin);
    res.headers.set("Access-Control-Allow-Credentials", "true");
  }
  return res;
}
