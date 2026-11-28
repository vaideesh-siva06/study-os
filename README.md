# StudyOS

An AI study workspace for college students. Upload your course materials, then chat with a tutor that answers from your own notes, and turn those notes into study guides, flashcards, practice quizzes and short explainer videos. Chat and study-artifact generation run on **Gemini first** (Firebase AI Logic), with Gemini Nano in the browser and [Ollama](https://ollama.com) as local fallbacks. Files and the search index live in **Supabase**.

## Features

- **Study Materials**: upload files or whole folders (drag and drop supported, up to 25 MB per file). Files are chunked, embedded with Gemini and indexed so the tutor can search them.
  - **All materials page**: a folder sidebar (with counts and an Unfiled group), a search bar (matches file and folder names), and bulk delete of a whole folder instead of file by file.
  - **Preview**: PDFs, images and text open in the viewer. `.pptx` decks render as slides in a scrollable box, in your browser (client-side, nothing is uploaded to a third party). Legacy `.ppt` can't be previewed; use Download.
  - **Make searchable**: each file shows whether the tutor can search it, with a button to (re)index it.
  - Files can be renamed.
- **AI Tutor**: streaming chat with an orchestrator that routes each message to the right agent:
  - subject tutors for math, science, coding (CS, only for real coding questions), English and humanities, plus a general tutor (summaries go here)
  - a vision agent for images (drag, paste or attach)
  - your uploaded materials are searched on nearly every message, and the web is searched for current events (with freshness and publish dates)
  - a live list of the steps it is taking (understanding, searching your materials, reading a file, searching the web, writing the answer)
  - the model that produced each reply is shown under it
  - voice input and spoken replies (Kokoro text-to-speech)
  - richer markdown: tables, code blocks, math and lists
- **Study Guides**: generated from your materials, organized in folders, with highlights and notes you can attach to any passage.
  - **Manual editing** of the text.
  - **AI editing**: ask for a change ("bold the key terms", "add a Python example") and review the proposed edit before applying it. Supports bold and fenced code blocks.
- **Flashcards**: generated sets, organized in folders, with a study mode.
- **Practice Quizzes**: multiple-choice quizzes with explanations; attempts are tracked.
- **Explainer videos**: the tutor writes a scene plan and [Remotion](remotion/README.md) renders a narrated mp4 (local only).
- **Planner and Analytics**: a study calendar, a streak, and progress charts. When you add an item, the "Link to" choices depend on its type: study sessions and study guides link to guides; practice quizzes and exams link to quizzes.
- **Material picker**: quizzes, flashcards and guides can use all your files, specific files, or whole folders.

## How it works

```
Browser ──► streamChat (lib/gemini.ts)
   │          1. retrieve from your materials (/api/tutor/context)
   │          2. web search if the message needs it (/api/tutor/search)
   │          3. Gemini via Firebase AI Logic, tried in order:
   │               NEXT_PUBLIC_GEMINI_MODEL → gemini-4-hydrogen
   │               → gemini-3.8-flash → gemini-3.5-flash-lite
   │          4. Gemini Nano (Chrome, on-device)
   │          5. server: /api/tutor ──► orchestrator ──► Ollama agents
   │
   Server: RAG = Gemini embeddings + Supabase pgvector
           Files = Supabase Storage (private bucket)
```

- **Gemini first** (`lib/gemini.ts`): the models above are tried in order. A quota error (429) moves on to the next model without pausing Gemini; configuration errors and timeouts pause the cloud path for 5 minutes. If every Gemini model fails, Nano and then Ollama answer. Summaries, flashcards, quizzes and guides, and AI guide edits also use Gemini first.
- **Server-only requests**: voice, images and video go straight to `/api/tutor`.
- **Orchestrator** (`lib/agents.ts`): on the Ollama path a small model classifies each message (agent, subject, whether to search materials or the web). Keyword safety nets keep, for example, coding off non-coding questions and force web search for current events.
- **RAG** (`lib/rag.ts`): PDF and text extraction, chunking, Gemini embeddings (768-dimensional) and a Supabase Postgres table (`document_chunks`) searched with the `match_document_chunks` function. Searches are filtered per user. Ollama's `embeddinggemma` is used if Gemini isn't configured; each row records which embedding model made it so vectors are never mixed.
- **Storage** (`lib/storage.ts`): uploaded files and the materials list live in a private Supabase Storage bucket, in development and production alike. There is no local-disk fallback; without Supabase configured, uploads return a 503 that says what to set. Guides, flashcards, quizzes, planner events and chats are stored per user in Firestore.
- **Production hardening**: API CORS allowlist (`ALLOWED_ORIGINS`, enforced in `proxy.ts`), `JWT_SECRET` required in production, standalone Next.js build.
- **Logging**: the server logs every model call (`[model] role=… model=…`) and routing decision (`[tutor] routed: …`). The browser console logs `[gemini] …` and `[nano] …` messages.

## Tech stack

Next.js 16 (App Router) · React 19 · TypeScript · Tailwind CSS 4 · Firebase (Auth, Firestore, App Check, AI Logic) · Gemini · Supabase (Storage + pgvector) · Ollama via LangChain · pptx-preview · Remotion · Kokoro TTS · LangSearch · Cloudflare Containers

## Getting started

### Prerequisites

- Node.js 20 or newer
- A Firebase project with Authentication, Firestore and AI Logic (Gemini Developer API) enabled
- A Supabase project with a **private** Storage bucket and the schema from `supabase/schema.sql`
- A Gemini API key from [aistudio.google.com/apikey](https://aistudio.google.com/apikey) (embeddings for materials search)
- Optional: [Ollama](https://ollama.com), as the local fallback when Gemini is unavailable
- Optional: `ffmpeg` and `cd remotion && npm install` for explainer videos (see [`remotion/README.md`](remotion/README.md))
- Optional: desktop Chrome with Gemini Nano enabled
- Optional: a [LangSearch](https://langsearch.com) API key for web search

### Supabase setup

1. Create a private Storage bucket (Dashboard > Storage).
2. Run `supabase/schema.sql` once in the SQL Editor. It adapts your `document_chunks` table (768-dim vectors, row-level security, the `match_document_chunks` function and its grants).
3. Create a **secret** API key (`sb_secret_…`, Project Settings > API Keys). It is server-only and bypasses row-level security, so never put it in a `NEXT_PUBLIC_` variable.
4. After changing embedding models, or for files uploaded earlier, sign in and `POST /api/materials/reindex` (or use the per-file "Make searchable" button).

### Install and run

```bash
npm install

# optional: local fallback models (or set your own in .env)
ollama pull gemma4:12b
ollama pull llama3.1:8b
ollama pull deepseek-r1
ollama pull qwen3-vl:8b
ollama pull embeddinggemma

npm run dev
```

Open <http://localhost:3000>. Deploy the Firestore rules from `firestore.rules` to your Firebase project so each user can read and write only their own data.

### Configuration (`.env`)

Firebase (all `NEXT_PUBLIC_*` values come from your Firebase web app settings):

```
NEXT_PUBLIC_FIREBASE_API_KEY=
NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=
NEXT_PUBLIC_FIREBASE_PROJECT_ID=
NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET=
NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=
NEXT_PUBLIC_FIREBASE_APP_ID=
NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID=
NEXT_PUBLIC_RECAPTCHA_SITE_KEY=                   # App Check (production)
NEXT_PUBLIC_FIREBASE_APPCHECK_DEBUG_TOKEN=        # App Check (development only)
NEXT_PUBLIC_GEMINI_MODEL=                         # first Gemini model to try
```

Gemini, storage and server settings:

| Variable | Purpose | Default |
| --- | --- | --- |
| `GEMINI_API_KEY` | Gemini embeddings for materials search | none |
| `GEMINI_MIN_SCORE` | minimum similarity for Gemini search hits | `0.55` |
| `SUPABASE_URL` | Supabase project URL | none (required) |
| `SUPABASE_BUCKET` | private Storage bucket name | none (required) |
| `SUPABASE_SECRET_KEY` | `sb_secret_…` key (server only; legacy `SUPABASE_SERVICE_ROLE_KEY` still read) | none (required) |
| `JWT_SECRET` | session signing; required in production | dev-only default |
| `ALLOWED_ORIGINS` | comma-separated origins allowed by API CORS | same-origin only |
| `LANGSEARCH_API_KEY` | web search (skipped if unset) | none |

Server-side LLM provider (`lib/llm.ts`): production builds use Gemini through the Gemini API (`GEMINI_API_KEY`); `npm run dev` uses Ollama. In dev, `LLM_PROVIDER=gemini` switches to Gemini; production ignores `LLM_PROVIDER` and always uses Gemini; `GEMINI_MODEL` and `GEMINI_ROUTER_MODEL` pick the Gemini models.

Ollama (local dev / `LLM_PROVIDER=ollama`):

| Variable | Purpose | Default |
| --- | --- | --- |
| `OLLAMA_BASE_URL` | Ollama server | `http://localhost:11434` |
| `OLLAMA_MODEL` | general tutor, and the fallback for other roles | `gemma4:12b` |
| `OLLAMA_ROUTER_MODEL` | orchestrator and classifier | `llama3.1:8b` |
| `OLLAMA_MATH_MODEL`, `OLLAMA_SCIENCE_MODEL` | reasoning tutors | `deepseek-r1:latest` |
| `OLLAMA_CS_MODEL`, `OLLAMA_ENGLISH_MODEL`, `OLLAMA_HUMANITIES_MODEL` | coding, English and humanities tutors | `OLLAMA_MODEL` |
| `OLLAMA_FLASHCARD_MODEL`, `OLLAMA_QUIZ_MODEL`, `OLLAMA_GUIDE_MODEL`, `OLLAMA_VIDEO_MODEL` | study-artifact agents | `OLLAMA_MODEL` |
| `OLLAMA_VISION_MODEL` | image questions | `qwen3-vl:8b` |
| `OLLAMA_EMBED_MODEL` | embeddings if Gemini isn't configured | `embeddinggemma` |

Using a different Ollama model per role makes Ollama swap models in memory, so the default is one model for most roles.

`.env.production` holds only public build-time values (the `NEXT_PUBLIC_*` variables). Secrets are never baked into the image.

### Gemini Nano (optional)

In desktop Chrome, enable `chrome://flags/#prompt-api-for-gemini-nano` and restart. The model downloads after you first type in the chat box (several GB). It is used after the Gemini cloud models and before Ollama. Open the browser console to see why it was skipped (`[nano] …`).

## Deploying to Cloudflare

The app ships as a Docker image (`Dockerfile`, Next.js standalone) run by Cloudflare Containers behind a small Worker (`worker/index.ts`, configured in `wrangler.jsonc`). Set the secrets (`JWT_SECRET`, `GEMINI_API_KEY`, `SUPABASE_SECRET_KEY`, optionally `LANGSEARCH_API_KEY`) with `wrangler secret put`, then:

```bash
npm run cf:check    # type-check the Worker
npm run cf:deploy   # build the image, push it, deploy the Worker
```

See [`DEPLOY.md`](DEPLOY.md) for the full checklist (App Check, authorized domains, Supabase, CORS) and caveats: Ollama and video rendering aren't available inside Cloudflare, and `max_instances` stays at 1.

## Project layout

```
app/
  api/            tutor, materials (+ reindex), guides (+ edit), flashcards, quizzes, videos, auth
  dashboard/      materials, guides, flashcards, quizzes, tutor, planner, analytics, settings
components/       file picker, material rows, PPTX preview, rename input, sidebar, markdown
lib/              gemini (client-side Gemini chain + generation), studygen (templates and parsers),
                  agents (orchestrator), rag, storage, materials, freshness, websearch, cors, jwt,
                  ondevice, guides, flashcards, quizzes, planner, firebase
supabase/         schema.sql (pgvector table and search function)
worker/           Cloudflare Worker that fronts the container
proxy.ts          API CORS gate
Dockerfile        production image
wrangler.jsonc    Cloudflare config
remotion/         explainer-video renderer
firestore.rules   per-user security rules
```

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | start the dev server |
| `npm run build` | production build |
| `npm start` | run the production build |
| `npm run lint` | run ESLint |
| `npm run cf:check` | type-check the Cloudflare Worker |
| `npm run cf:deploy` | build and deploy to Cloudflare |

## Notes

- This version of Next.js has breaking changes from older releases. See `AGENTS.md` before changing framework code.
- The tutor can search PDFs and text files. `.pptx` files can be previewed but their text isn't indexed yet.
- Gemini free-tier models have daily quotas; when one is exhausted the chain moves to the next, then to Nano and Ollama.
