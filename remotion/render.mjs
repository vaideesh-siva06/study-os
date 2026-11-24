// Usage: node render.mjs <job-dir>
// Reads <job-dir>/spec.json (+ <job-dir>/public/*.mp3 narration) and writes <job-dir>/out.mp4.
import path from "node:path";
import fs from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { bundle } from "@remotion/bundler";
import { ensureBrowser, renderMedia, selectComposition } from "@remotion/renderer";

const here = path.dirname(fileURLToPath(import.meta.url));
const job = path.resolve(process.argv[2] ?? "");
const spec = JSON.parse(await fs.readFile(path.join(job, "spec.json"), "utf8"));

await ensureBrowser(); // downloads Chrome Headless Shell once (cached in node_modules/.remotion)

const serveUrl = await bundle({
  entryPoint: path.join(here, "src", "index.ts"),
  publicDir: path.join(job, "public"),
  outDir: path.join(job, "bundle"),
});
const composition = await selectComposition({ serveUrl, id: "Explain", inputProps: spec });

// REMOTION_SCALE: 0.5 = 960x540 (fast, default), 0.67 = 1280x720, 1 = 1920x1080.
const scale = Number(process.env.REMOTION_SCALE) || 0.5;
let last = -1;
await renderMedia({
  composition,
  serveUrl,
  codec: "h264",
  outputLocation: path.join(job, "out.mp4"),
  inputProps: spec,
  scale,
  crf: 24,
  concurrency: Number(process.env.REMOTION_CONCURRENCY) || null,
  onProgress: ({ progress }) => {
    const pct = Math.floor(progress * 10) * 10;
    if (pct !== last) { last = pct; console.log(`render ${pct}%`); }
  },
});
console.log("done");
