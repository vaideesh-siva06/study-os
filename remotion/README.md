# Explainer videos (Remotion)

When a student asks the tutor for a video, the **video agent** writes a JSON scene plan (title / steps / bullets /
graph / flow / answer / code slides, each with narration). `lib/video.ts` validates it, narrates each scene offline,
and `render.mjs` renders the `Explain` composition in `src/` to mp4. The chat plays it from `/api/videos/<id>`
(stored in `storage/videos/<uid>/`). No model-written code is executed.

## Setup (macOS)
```bash
brew install ffmpeg
cd remotion && npm install   # Chrome Headless Shell downloads itself on the first render
```
- Narration uses the built-in macOS `say` voice (offline). Change it with `STUDYOS_VOICE` (see `say -v '?'`).
  Without `say`, videos render silent with estimated timings.

## Settings (.env)
- `OLLAMA_VIDEO_MODEL` — model that writes the scene plans (defaults to `OLLAMA_MODEL`).
- `REMOTION_SCALE` — `0.5` = 960x540 (default, fastest), `0.67` = 1280x720, `1` = 1920x1080.
- `REMOTION_CONCURRENCY` — parallel render tabs (defaults to half your CPU cores).
- `REMOTION_TIMEOUT_MS` — render time limit (default 8 minutes).
