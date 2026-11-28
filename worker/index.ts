import { Container, getContainer } from "@cloudflare/containers";

/**
 * Cloudflare entry point: a Worker that forwards every request to one StudyOS container (the Next.js server built by ../Dockerfile).
 * Runtime settings and secrets come from the Worker's environment (wrangler.jsonc "vars" and `wrangler secret put`) and are handed to the container.
 */
interface Env {
  STUDYOS: DurableObjectNamespace<StudyOS>;
  // Secrets (wrangler secret put <NAME>)
  JWT_SECRET: string;
  LANGSEARCH_API_KEY?: string;
  GEMINI_API_KEY?: string; // Gemini embeddings for searching uploaded materials
  SUPABASE_SECRET_KEY?: string; // Supabase secret key (sb_secret_...)
  SUPABASE_SERVICE_ROLE_KEY?: string; // legacy name, still accepted until the legacy keys are retired
  // Plain vars (wrangler.jsonc)
  ALLOWED_ORIGINS?: string;
  OLLAMA_BASE_URL?: string;
  SUPABASE_URL?: string;
  SUPABASE_BUCKET?: string;
}

export class StudyOS extends Container<Env> {
  defaultPort = 8080;
  sleepAfter = "30m"; // stops after 30 idle minutes; the next request cold-starts it (a few seconds)
  enableInternet = true; // needs to reach Firebase and, optionally, your Ollama server

  constructor(ctx: DurableObjectState<{}>, env: Env) {
    super(ctx, env);
    // Only pass values that are set: the container ignores undefined, but a blank string would override a default.
    const vars: Record<string, string | undefined> = {
      NODE_ENV: "production",
      JWT_SECRET: env.JWT_SECRET,
      LANGSEARCH_API_KEY: env.LANGSEARCH_API_KEY,
      ALLOWED_ORIGINS: env.ALLOWED_ORIGINS,
      OLLAMA_BASE_URL: env.OLLAMA_BASE_URL,
      GEMINI_API_KEY: env.GEMINI_API_KEY,
      SUPABASE_URL: env.SUPABASE_URL,
      SUPABASE_BUCKET: env.SUPABASE_BUCKET,
      SUPABASE_SECRET_KEY: env.SUPABASE_SECRET_KEY,
      SUPABASE_SERVICE_ROLE_KEY: env.SUPABASE_SERVICE_ROLE_KEY,
    };
    this.envVars = Object.fromEntries(Object.entries(vars).filter(([, v]) => v)) as Record<string, string>;
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    // One shared instance. Uploaded files and the search index both live in Supabase, so the container itself holds no data.
    const container = getContainer(env.STUDYOS, "main");
    return container.fetch(request);
  },
};
