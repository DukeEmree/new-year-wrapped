/**
 * Film renderer: renders `<world>-film` (normal, fast, section-only, or teaser) to MP4 and verifies with ffprobe.
 * Adds AAC audio if public/music/film.wav exists; otherwise renders silently.
 *
 * Usage: node scripts/film.mjs [outDir=../out] [world ...] [--draft] [--fast | --section=reddit | --teaser]
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, statSync } from "node:fs";
import path from "node:path";
import { bundle } from "@remotion/bundler";
import { getCompositions, renderMedia } from "@remotion/renderer";
import { enableTailwind } from "@remotion/tailwind-v4";

const args = process.argv.slice(2);
const draft = args.includes("--draft");
const teaser = args.includes("--teaser");
const variant = args.find((a) => a.startsWith("--section="))?.slice("--section=".length) ?? (args.includes("--fast") ? "fast" : undefined);
const jobs = teaser ? ["teaser", "film-teaser", "film-teaser-fast"].map((n) => [n, n]) : [[variant ? `film-${variant}` : "film", variant ? `film-${variant}` : "film"]];
const [outDir = "../out", ...worldArgs] = args.filter((a) => !a.startsWith("--"));
const worlds = worldArgs.length ? worldArgs : ["notifications", "wrapped", "passport"];
const root = path.resolve(import.meta.dirname, "..");

const serveUrl = await bundle({
  entryPoint: path.join(root, "remotion/index.ts"),
  webpackOverride: (config) => {
    const c = enableTailwind(config);
    return { ...c, resolve: { ...c.resolve, alias: { ...c.resolve?.alias, "@": path.join(root, "src") } } };
  },
});
const chromiumOptions = { gl: process.env.WRAPPED_GL ?? "angle-egl" };
const concurrency = Number(process.env.WRAPPED_CONCURRENCY ?? 8);
const comps = await getCompositions(serveUrl, { chromiumOptions });

let failed = false;
for (const [world, [name, suffix]] of worlds.flatMap((w) => jobs.map((j) => [w, j]))) {
  const id = `${world}-${suffix}`;
  const comp = comps.find((c) => c.id === id);
  if (!comp) throw new Error(`Composition not found: ${id}`);
  if (comp.props.ids && !comp.props.ids.length) {
    console.log(`skipped (no data): ${id}`);
    continue;
  }
  const hasAudio = Boolean(comp.props.music) || suffix.includes("teaser");
  const out = path.resolve(outDir, world, draft ? `${name}-draft.mp4` : `${name}.mp4`);
  mkdirSync(path.dirname(out), { recursive: true });
  const t0 = Date.now();
  let last = -1;
  await renderMedia({
    composition: comp,
    serveUrl,
    codec: "h264",
    pixelFormat: "yuv420p",
    crf: draft ? 26 : 19,
    scale: draft ? 0.5 : 1,
    muted: !hasAudio,
    audioCodec: "aac",
    outputLocation: out,
    chromiumOptions,
    concurrency,
    onProgress: ({ progress }) => {
      const pct = Math.floor(progress * 10) * 10;
      if (pct !== last) {
        last = pct;
        process.stdout.write(`${world}: ${pct}%\n`);
      }
    },
  });
  const probe = JSON.parse(execFileSync("ffprobe", ["-v", "error", "-show_entries", "stream=codec_type,codec_name,width,height,nb_frames:format=duration", "-of", "json", out]));
  const v = probe.streams.find((s) => s.codec_type === "video");
  const a = probe.streams.find((s) => s.codec_type === "audio");
  const ok = v && Number(v.nb_frames) === comp.durationInFrames && v.width === (draft ? 540 : 1080) && Boolean(a) === hasAudio;
  failed ||= !ok;
  console.log(
    `${ok ? "ok   " : "FAIL "} ${out}  ${v?.width}x${v?.height}  ${v?.nb_frames} frames  ${Number(probe.format.duration).toFixed(1)}s  ` +
      `${a ? "audio" : "silent"}  ${(statSync(out).size / 1e6).toFixed(1)} MB  ${((Date.now() - t0) / 1000).toFixed(0)}s`,
  );
}
if (failed) process.exit(1);
