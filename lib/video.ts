import { spawn } from "child_process";
import { promises as fs } from "fs";
import path from "path";
import { randomUUID } from "crypto";
import { z } from "zod";

/**
 * Renders explainer videos with Remotion. The model writes a JSON scene spec (no code is ever executed);
 * each scene's narration is synthesized offline (macOS `say` + ffmpeg), then remotion/render.mjs renders the
 * fixed "Explain" composition to mp4. Finished videos are kept per user in storage/videos/<uid>/<id>.mp4
 * and served by /api/videos/[id]. Setup: see remotion/README.md.
 */
const REMOTION_DIR = path.join(process.cwd(), "remotion");
const VIDEOS = path.join(process.cwd(), "storage", "videos");
const TIMEOUT_MS = Number(process.env.REMOTION_TIMEOUT_MS) || 8 * 60 * 1000;
const VOICE = process.env.STUDYOS_VOICE || "Samantha";
const FPS = 30;
const PATH_ENV = "/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin";

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export const videoPath = (uid: string, id: string) => path.join(VIDEOS, uid.replace(/[^\w-]/g, "_"), `${id}.mp4`);

// ── Scene spec (what the video agent must produce) ───────────────────────────
const text = (max: number) => z.string().trim().min(1).max(max);
const narration = text(400);
const SceneSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("title"), heading: text(80), subtitle: text(120).optional(), narration }),
  z.object({ type: z.literal("steps"), heading: text(80).optional(), lines: z.array(z.object({ text: text(60), note: text(90).optional() })).min(1).max(5), narration }),
  z.object({ type: z.literal("bullets"), heading: text(80), items: z.array(text(90)).min(1).max(5), narration }),
  z.object({ type: z.literal("graph"), heading: text(80).optional(), fn: text(80), xMin: z.number(), xMax: z.number(), caption: text(90).optional(), narration }),
  z.object({ type: z.literal("flow"), heading: text(80).optional(), nodes: z.array(text(50)).min(2).max(6), narration }),
  z.object({ type: z.literal("answer"), heading: text(80).optional(), text: text(80), narration }),
  z.object({ type: z.literal("code"), heading: text(80).optional(), code: z.string().min(1).max(700), narration }),
]);
const SpecSchema = z.object({ title: text(100), scenes: z.array(SceneSchema).min(2).max(12) });
export type VideoSpec = z.infer<typeof SpecSchema>;

/** Parses the model's reply (JSON, optionally fenced) into a validated spec, or returns an error the model can act on. */
export function parseSpec(reply: string): { ok: true; spec: VideoSpec } | { ok: false; error: string } {
  const body = (/```(?:json)?\s*\n?([\s\S]*?)```/i.exec(reply)?.[1] ?? reply).trim();
  const start = body.indexOf("{"), end = body.lastIndexOf("}");
  if (start < 0 || end <= start) return { ok: false, error: "Reply was not a JSON object." };
  let json: unknown;
  try {
    json = JSON.parse(body.slice(start, end + 1));
  } catch (e) {
    return { ok: false, error: `Invalid JSON: ${(e as Error).message}` };
  }
  const r = SpecSchema.safeParse(json);
  if (!r.success) {
    const issues = r.error.issues.slice(0, 5).map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`).join("; ");
    return { ok: false, error: `Spec rejected: ${issues}` };
  }
  for (const [i, s] of r.data.scenes.entries()) {
    if (s.type === "graph" && !(s.xMin < s.xMax)) return { ok: false, error: `scenes.${i}: xMin must be less than xMax` };
  }
  return { ok: true, spec: r.data };
}

// ── Process helpers ──────────────────────────────────────────────────────────
function run(cmd: string, args: string[], cwd: string, timeoutMs: number, signal?: AbortSignal, extraEnv: Record<string, string> = {}) {
  return new Promise<{ code: number | null; out: string }>((resolve) => {
    const env: Record<string, string | undefined> = { PATH: PATH_ENV, HOME: process.env.HOME ?? "", ...extraEnv };
    const child = spawn(cmd, args, { cwd, env: env as NodeJS.ProcessEnv });
    let out = "";
    const add = (d: Buffer) => { out = (out + d.toString()).slice(-20000); };
    child.stdout.on("data", add);
    child.stderr.on("data", add);
    const kill = () => child.kill("SIGKILL");
    const timer = setTimeout(() => { out += "\nRender timed out."; kill(); }, timeoutMs);
    signal?.addEventListener("abort", kill, { once: true });
    child.on("close", (code) => { clearTimeout(timer); resolve({ code, out }); });
    child.on("error", (e) => { clearTimeout(timer); resolve({ code: 1, out: String(e) }); });
  });
}

/** True when the Remotion project's dependencies are installed (`npm install` in remotion/) and ffmpeg is on PATH. */
export async function videoReady() {
  try {
    await fs.access(path.join(REMOTION_DIR, "node_modules", "@remotion", "renderer"));
  } catch {
    return false;
  }
  return (await run("which", ["ffmpeg"], process.cwd(), 5000)).code === 0;
}

const lastLines = (s: string, n = 15) => s.replace(/\x1b\[[0-9;]*m/g, "").split("\n").filter((l) => l.trim()).slice(-n).join("\n");

/** Narrates one scene to an mp3 in `dir`; returns its duration in seconds (or null if `say` is unavailable). */
async function narrate(dir: string, name: string, line: string, signal?: AbortSignal): Promise<number | null> {
  const aiff = path.join(dir, `${name}.aiff`), mp3 = path.join(dir, `${name}.mp3`);
  const say = await run("say", ["-v", VOICE, "-r", "175", "-o", aiff, "--", line], dir, 120000, signal);
  if (say.code !== 0) return null;
  const enc = await run("ffmpeg", ["-y", "-loglevel", "error", "-i", aiff, "-codec:a", "libmp3lame", "-q:a", "4", mp3], dir, 120000, signal);
  await fs.rm(aiff, { force: true });
  if (enc.code !== 0) return null;
  const probe = await run("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", mp3], dir, 15000, signal);
  const secs = parseFloat(probe.out.trim());
  return Number.isFinite(secs) && secs > 0 ? secs : null;
}

export type RenderResult = { ok: true; id: string } | { ok: false; error: string };

/** Narrates and renders a validated spec. On failure returns a short error the model can use to fix its spec. */
export async function renderVideo(uid: string, spec: VideoSpec, signal?: AbortSignal): Promise<RenderResult> {
  const id = randomUUID();
  const job = path.join(VIDEOS, ".jobs", id);
  const pub = path.join(job, "public");
  await fs.mkdir(pub, { recursive: true });
  try {
    const scenes = [];
    for (const [i, s] of spec.scenes.entries()) {
      const secs = await narrate(pub, `s${i}`, s.narration, signal);
      const spoken = secs ?? Math.max(2.5, s.narration.split(/\s+/).length / 2.6); // no voice: estimate reading time
      scenes.push({ ...s, audio: secs ? `s${i}.mp3` : undefined, frames: Math.ceil((spoken + 0.9) * FPS) });
    }
    await fs.writeFile(path.join(job, "spec.json"), JSON.stringify({ title: spec.title, fps: FPS, scenes }));

    const r = await run(process.execPath, [path.join(REMOTION_DIR, "render.mjs"), job], REMOTION_DIR, TIMEOUT_MS, signal, {
      REMOTION_SCALE: process.env.REMOTION_SCALE ?? "",
      REMOTION_CONCURRENCY: process.env.REMOTION_CONCURRENCY ?? "",
    });
    const out = path.join(job, "out.mp4");
    const exists = await fs.access(out).then(() => true, () => false);
    if (r.code !== 0 || !exists) return { ok: false, error: lastLines(r.out) };

    const dest = videoPath(uid, id);
    await fs.mkdir(path.dirname(dest), { recursive: true });
    await fs.copyFile(out, dest);
    return { ok: true, id };
  } finally {
    await fs.rm(job, { recursive: true, force: true });
  }
}

export async function deleteUserVideos(uid: string) {
  await fs.rm(path.join(VIDEOS, uid.replace(/[^\w-]/g, "_")), { recursive: true, force: true });
}
