# StudyOS

An AI study workspace for college students. Upload your course materials, then chat with a tutor that answers from your own notes, and turn those notes into study guides, flashcards, practice quizzes and short explainer videos. It mostly runs locally: models run on [Ollama](https://ollama.com), files and the search index live on your disk, and Gemini Nano can answer simple chat directly in the browser.

## Features

- **Study Materials**: upload files or whole folders (drag and drop supported, up to 25 MB per file). Files are chunked, embedded and indexed so the tutor can search them. Files can be renamed.
- **AI Tutor**: streaming chat with an orchestrator that routes each message to the right agent:
  - subject tutors for math, science, coding (CS), English and humanities, plus a general tutor
  - a vision agent for images (drag, paste or attach)
  - optional web search for current-events questions
  - voice input and spoken replies (Kokoro text-to-speech)
- **Study Guides**: generated from your materials, organized in folders, with highlights and notes you can attach to any passage. Guides can be renamed.
- **Flashcards**: generated sets, organized in folders, with a study mode.
- **Practice Quizzes**: multiple-choice quizzes with explanations; attempts are tracked.
- **Explainer videos**: the tutor writes a scene plan and [Remotion](remotion/README.md) renders a narrated mp4.
- **Planner and Analytics**: a study calendar, a streak, and progress charts.
- **Material picker**: quizzes, flashcards and guides can use all your files, specific files, or whole folders.

## How it works

```
Browser ──► /api/tutor ──► orchestrator (small router model)
   │                          ├─ general / subject tutors (Ollama)
   │                          ├─ flashcards · quiz · guide · video agents
   │                          └─ vision agent (images)
   │                               ▲
   │                     RAG: LanceDB + Ollama embeddings over your uploads
   │                     Web: LangSearch (only when a message needs it)
   │
   └─ Gemini Nano (Chrome, on-device) answers plain chat first;
      anything else, or any failure, falls back to /api/tutor
```

- **Orchestrator** (`lib/agents.ts`): a small model classifies each message (agent, subject, whether to search materials or the web). Keyword safety nets stop it from, for example, making a video or searching the web when you didn't ask.
- **RAG** (`lib/rag.ts`): PDF and text extraction, chunking, `embeddinggemma` embeddings, and an embedded LanceDB table in `storage/lancedb`. Searches are filtered per user.
- **On-device first** (`lib/ondevice.ts`): plain text chat is tried on Gemini Nano through the Firebase AI Logic hybrid SDK. Voice, images, requests for study artifacts, questions about your files, and web questions always go to the server.
- **Storage**: uploaded files and indexes are kept under `storage/` (gitignored). Guides, flashcards, quizzes, planner events and chats are stored per user in Firestore.
- **Logging**: the server logs every model call (`[model] role=… model=…`) and every routing decision (`[tutor] routed: …`). The browser console logs `[nano] …` messages.

## Tech stack

Next.js 16 (App Router) · React 19 · TypeScript · Tailwind CSS 4 · Firebase (Auth, Firestore, App Check, AI Logic) · Ollama via LangChain · LanceDB · Remotion · Kokoro TTS · LangSearch

## Getting started

### Prerequisites

- Node.js 20 or newer
- [Ollama](https://ollama.com) running locally, with the models you use pulled (defaults below)
- A Firebase project with Authentication and Firestore enabled
- Optional: `ffmpeg` and `cd remotion && npm install` for explainer videos (see [`remotion/README.md`](remotion/README.md))
- Optional: desktop Chrome with Gemini Nano enabled, for on-device chat
- Optional: a [LangSearch](https://langsearch.com) API key for web search

### Install and run

```bash
npm install

# pull the default models (or set your own in .env)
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
```

Models and services:

| Variable | Purpose | Default |
| --- | --- | --- |
| `OLLAMA_BASE_URL` | Ollama server | `http://localhost:11434` |
| `OLLAMA_MODEL` | general tutor, and the fallback for other roles | `gemma4:12b` |
| `OLLAMA_ROUTER_MODEL` | orchestrator and classifier | `llama3.1:8b` |
| `OLLAMA_MATH_MODEL`, `OLLAMA_SCIENCE_MODEL` | reasoning tutors | `deepseek-r1:latest` |
| `OLLAMA_CS_MODEL`, `OLLAMA_ENGLISH_MODEL`, `OLLAMA_HUMANITIES_MODEL` | coding, English and humanities tutors | `OLLAMA_MODEL` |
| `OLLAMA_FLASHCARD_MODEL`, `OLLAMA_QUIZ_MODEL`, `OLLAMA_GUIDE_MODEL`, `OLLAMA_VIDEO_MODEL` | study-artifact agents | `OLLAMA_MODEL` |
| `OLLAMA_VISION_MODEL` | image questions | `qwen3-vl:8b` |
| `OLLAMA_EMBED_MODEL` | embeddings for RAG | `embeddinggemma` |
| `LANGSEARCH_API_KEY` | web search (skipped if unset) | none |

Using a different model per role makes Ollama swap models in memory, so the default is one model for most roles.

### Gemini Nano (optional)

In desktop Chrome, enable `chrome://flags/#prompt-api-for-gemini-nano` and restart. The model downloads after you first type in the chat box (several GB). Until it is ready, or when it can't answer, the tutor uses Ollama. Open the browser console to see why (`[nano] …`).

## Project layout

```
app/
  api/            tutor, materials, guides, flashcards, quizzes, videos, auth
  dashboard/      materials, guides, flashcards, quizzes, tutor, planner, analytics, settings
components/       shared UI (file picker, material rows, rename input, sidebar, markdown)
lib/              agents (orchestrator + agents), rag, ollama, ondevice, websearch,
                  materials, guides, flashcards, quizzes, planner, firebase
remotion/         explainer-video renderer
firestore.rules   per-user security rules
storage/          local uploads, RAG index, rendered videos (gitignored)
```

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | start the dev server |
| `npm run build` | production build |
| `npm start` | run the production build |
| `npm run lint` | run ESLint |

## Notes

- This version of Next.js has breaking changes from older releases. See `AGENTS.md` before changing framework code.
- Uploaded files and the search index are stored on the machine running the server, so a hosted deployment needs persistent disk and an Ollama instance it can reach.
