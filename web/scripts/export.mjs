/**
 * Batch slide exporter: renders every available slide for the requested worlds as
 * PNG (final settled frame) and silent H.264 / yuv420p MP4, verified with ffprobe.
 *
 * Usage: node scripts/export.mjs [outDir=../out] [world ...] [--only id,id] [--png-only]
 * Output: <out>/<world>/png/NN-id.png and <out>/<world>/mp4/NN-id.mp4
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, statSync } from "node:fs";
import path from "node:path";
import { bundle } from "@remotion/bundler";
import { getCompositions, renderMedia, renderStill } from "@remotion/renderer";
import { enableTailwind } from "@remotion/tailwind-v4";

const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const onlyIdx = args.indexOf("--only");
const only = onlyIdx >= 0 ? args[onlyIdx + 1].split(",") : null;
const positional = args.filter((a, i) => !a.startsWith("--") && (onlyIdx < 0 || i !== onlyIdx + 1));
const [outDir = "../out", ...worldArgs] = positional;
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

const failures = [];
for (const world of worlds) {
  const list = comps.filter((c) => c.id.startsWith(`${world}-`) && !c.id.includes("-film") && !c.id.endsWith("-teaser"));
  let n = 0;
  for (const comp of list) {
    const id = comp.id.slice(world.length + 1);
    if (!comp.props.available) {
      console.log(`skipped (no data): ${comp.id}`);
      continue;
    }
    n += 1;
    if (only && !only.includes(id)) continue;
    const name = `${String(n).padStart(2, "0")}-${id}`;
    const png = path.resolve(outDir, world, "png", `${name}.png`);
    const mp4 = path.resolve(outDir, world, "mp4", `${name}.mp4`);
    mkdirSync(path.dirname(png), { recursive: true });
    mkdirSync(path.dirname(mp4), { recursive: true });

    await renderStill({ composition: comp, serveUrl, output: png, frame: comp.durationInFrames - 1, chromiumOptions });
    if (flag("--png-only")) {
      console.log(png);
      continue;
    }
    const t0 = Date.now();
    await renderMedia({
      composition: comp,
      serveUrl,
      codec: "h264",
      pixelFormat: "yuv420p",
      crf: 20,
      muted: true,
      outputLocation: mp4,
      chromiumOptions,
      concurrency,
    });
    const probe = JSON.parse(
      execFileSync("ffprobe", ["-v", "error", "-show_entries", "stream=codec_type,codec_name,width,height,nb_frames,pix_fmt", "-of", "json", mp4]),
    );
    const v = probe.streams.find((s) => s.codec_type === "video");
    const ok =
      v &&
      v.codec_name === "h264" &&
      v.pix_fmt === "yuv420p" &&
      v.width === 1080 &&
      v.height === 1920 &&
      Number(v.nb_frames) === comp.durationInFrames &&
      !probe.streams.some((s) => s.codec_type === "audio");
    const mb = (statSync(mp4).size / 1e6).toFixed(1);
    console.log(`${ok ? "ok   " : "FAIL "} ${world}/${name}  ${v?.nb_frames} frames  ${mb} MB  ${((Date.now() - t0) / 1000).toFixed(0)}s`);
    if (!ok) failures.push(mp4);
  }
}
if (failures.length) {
  console.error(`Failed verification (${failures.length}):\n${failures.join("\n")}`);
  process.exit(1);
}
