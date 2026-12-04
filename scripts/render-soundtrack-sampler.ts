/**
 * Renders a few seconds of every soundtrack track to an MP3, using the game's own synths in headless Chromium
 * (OfflineAudioContext) and ffmpeg for the encoding.
 *
 *   pnpm audio:sampler [out.mp3]
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { build } from "esbuild";
import { chromium } from "@playwright/test";

const out = path.resolve(process.argv[2] ?? "soundtrack-sampler.mp3");

async function main() {
  const bundle = await build({
    entryPoints: [path.resolve("src/audio/sampler.ts")],
    bundle: true,
    write: false,
    format: "iife",
    globalName: "TributeSampler",
    target: "es2022",
  });

  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await page.setContent("<!doctype html><title>sampler</title>");
    await page.addScriptTag({ content: bundle.outputFiles[0].text });
    const { wav, levels } = await page.evaluate(async () => {
      const s = (window as unknown as { TributeSampler: typeof import("../src/audio/sampler") }).TributeSampler;
      const buffer = await s.renderSampler();
      const bytes = s.encodeWav(buffer);
      let binary = "";
      for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      return { wav: btoa(binary), levels: s.samplerLevels(buffer) };
    });
    const dir = mkdtempSync(path.join(tmpdir(), "sampler-"));
    const wavPath = path.join(dir, "sampler.wav");
    writeFileSync(wavPath, Buffer.from(wav, "base64"));
    execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", wavPath, "-codec:a", "libmp3lame", "-b:a", "192k", out]);
    for (const l of levels) console.log(`${l.track.padEnd(10)} peak ${l.peak.toFixed(2)}  rms ${l.rms.toFixed(3)}`);
    console.log(`Wrote ${out}`);
  } finally {
    await browser.close();
  }
}

void main();
