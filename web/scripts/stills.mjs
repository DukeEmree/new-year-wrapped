/**
 * Render the final frame of slides as PNGs for visual review.
 * Usage: node scripts/stills.mjs [outDir=../out/review] [composition-id[@frame] ...]
 */
import path from "node:path";
import { bundle } from "@remotion/bundler";
import { getCompositions, renderStill } from "@remotion/renderer";
import { enableTailwind } from "@remotion/tailwind-v4";

const [outDir = "../out/review", ...only] = process.argv.slice(2);
const root = path.resolve(import.meta.dirname, "..");

const serveUrl = await bundle({
  entryPoint: path.join(root, "remotion/index.ts"),
  webpackOverride: (config) => {
    const c = enableTailwind(config);
    return { ...c, resolve: { ...c.resolve, alias: { ...c.resolve?.alias, "@": path.join(root, "src") } } };
  },
});
const chromiumOptions = { gl: process.env.WRAPPED_GL ?? "angle-egl" };
const comps = await getCompositions(serveUrl, { chromiumOptions });
const wanted = only.length
  ? only.map((a) => a.split("@"))
  : comps.filter((c) => !c.id.includes("-film") && !c.id.endsWith("-teaser") && c.props.available).map((c) => [c.id]);
for (const [id, at] of wanted) {
  const comp = comps.find((c) => c.id === id);
  if (!comp) {
    console.error(`Not found: ${id}`);
    continue;
  }
  const frame = at === undefined ? comp.durationInFrames - 1 : Math.min(Number(at), comp.durationInFrames - 1);
  const output = path.resolve(outDir, `${id}${at === undefined ? "" : `@${at}`}.png`);
  await renderStill({ composition: comp, serveUrl, output, frame, chromiumOptions });
  console.log(output);
}
