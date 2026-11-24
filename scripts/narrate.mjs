// Usage: node scripts/narrate.mjs <out-dir> <lines.json>
// Synthesizes each string in lines.json to <out-dir>/s<i>.wav with Kokoro (offline after the first model download).
import fs from "node:fs/promises";
import path from "node:path";
import { KokoroTTS } from "kokoro-js";

const [outDir, linesFile] = process.argv.slice(2);
const lines = JSON.parse(await fs.readFile(linesFile, "utf8"));
const tts = await KokoroTTS.from_pretrained("onnx-community/Kokoro-82M-v1.0-ONNX", { dtype: "q8", device: "cpu" });
for (const [i, text] of lines.entries()) {
  const audio = await tts.generate(text, { voice: process.env.STUDYOS_KOKORO_VOICE || "af_heart" });
  await audio.save(path.join(outDir, `s${i}.wav`));
  console.log(`s${i} ${audio.audio.length / audio.sampling_rate}`);
}
