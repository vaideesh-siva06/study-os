# Deploying StudyOS to Cloudflare (Containers)

The app runs as a Docker container (`Dockerfile`, Next.js standalone server) behind a small Worker (`worker/index.ts`).
Config: `wrangler.jsonc`.

## One-time setup
1. Install and start Docker Desktop (wrangler builds the image locally), then `npx wrangler login`.
2. Firebase console:
   - **App Check**: create a reCAPTCHA v3 key, put the site key in `.env.production` as `NEXT_PUBLIC_RECAPTCHA_SITE_KEY` (and register your domain). Do not use the debug token in production.
   - **Authentication > Settings > Authorized domains**: add your `*.workers.dev` or custom domain.
3. Secrets (stored by Cloudflare, never in the image):
   ```
   npx wrangler secret put JWT_SECRET          # e.g. the output of: openssl rand -hex 32
   npx wrangler secret put GEMINI_API_KEY      # Gemini embeddings (searching uploaded materials); key from aistudio.google.com/apikey
   npx wrangler secret put LANGSEARCH_API_KEY  # optional (web search for the Ollama tutor)
   ```
4. **File storage: Supabase Storage (required, development and production).** Create a **private** bucket (Supabase dashboard > Storage). Put the project URL and bucket name in
   `wrangler.jsonc` > `vars` (`SUPABASE_URL`, `SUPABASE_BUCKET`), create a **secret** API key (`sb_secret_…`, Project Settings > API Keys) and set it as a secret. It is server-only and
   bypasses row-level security: never expose it to the browser. (The legacy `service_role` key, retired in early 2027, is still read from `SUPABASE_SERVICE_ROLE_KEY`; you don't need the publishable key.)
   ```
   npx wrangler secret put SUPABASE_SECRET_KEY
   ```
   Without this, uploads and the materials list fail with a 503 explaining what to set. There is no local-disk fallback.
   **Search index:** run `supabase/schema.sql` once in the Supabase SQL Editor (adapts your `document_chunks` table and creates the `match_document_chunks` search function). Vectors are 768-dimensional.
   After switching from another index, run `POST /api/materials/reindex` while signed in to embed your existing files with Gemini.
5. Optional settings in `wrangler.jsonc` > `vars`: `ALLOWED_ORIGINS` (CORS) and `OLLAMA_BASE_URL`.

## Deploy
```
npm run cf:check    # type-check the Worker
npm run cf:deploy   # builds the image, pushes it, deploys the Worker
```
Test the image locally first: `docker build -t studyos . && docker run -p 8080:8080 -e JWT_SECRET=$(openssl rand -hex 32) studyos`.

## Things to know
- **Storage:** uploaded files, their list and the search index are all in Supabase, so the container holds no data and restarts are safe. Chats, guides, quizzes, flashcards and the planner are in Firestore.
- **Embeddings:** Gemini (`GEMINI_API_KEY`) is used first, Ollama second. Each row records which embedding model made it, so switching models never mixes vectors.
  Files first indexed with Ollama stay searchable while Ollama is reachable; to move them to Gemini, `POST /api/materials/reindex` while signed in (e.g. from the browser console: `fetch("/api/materials/reindex",{method:"POST"}).then(r=>r.json())`).
- **Ollama is not available** inside Cloudflare. Set `OLLAMA_BASE_URL` to a server you expose (e.g. through Cloudflare Tunnel), or run on Gemini only.
  With `GEMINI_API_KEY` set, materials search doesn't need Ollama.
- **Video generation (Remotion/ffmpeg) is not in the image**, so "make a video" reports that it isn't set up.
- **CORS**: `ALLOWED_ORIGINS` (comma-separated exact origins). The app's own pages are same-origin and don't need it.
- `max_instances` is 1 on purpose. The materials list is a single JSON file (no locking), so keep one instance.
