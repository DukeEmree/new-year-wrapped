/**
 * Render landing-page stills from SYNTHETIC demo data only.
 *
 * Usage: node scripts/landing-shots.mjs [outDir=public/landing] [--png-dir=<dir>] [--only=id1,id2]
 *
 * 1. Generates demo stats (`build_stats.py --demo`) into a fresh temp dir.
 * 2. Builds a Remotion bundle whose publicDir is a temp dir holding that
 *    demo stats.json + demo media/ plus whitelisted extras (sfx/,
 *    music-default/, cursor/) copied from web/public.
 * 3. Renders chosen compositions at their settled frame, scaled to
 *    540x960, and converts to WebP into outDir.
 *
 * NEVER reads/writes web/public/stats.json, web/public/media/,
 * web/public/music/, data/, out/ or config.yaml (see landing-shots-guard.mjs).
 */
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { bundle } from "@remotion/bundler";
import { getCompositions, renderStill } from "@remotion/renderer";
import { enableTailwind } from "@remotion/tailwind-v4";
import { assertLandingPathSafe } from "./landing-shots-guard.mjs";

const root = path.resolve(import.meta.dirname, ".."); // web/
const repoRoot = path.resolve(root, "..");
const pipelineDir = path.join(repoRoot, "pipeline");

const argv = process.argv.slice(2);
const pngDirArg = argv.find((a) => a.startsWith("--png-dir="))?.slice("--png-dir=".length);
const onlyArg = argv.find((a) => a.startsWith("--only="))?.slice("--only=".length);
const positional = argv.filter((a) => !a.startsWith("--"));
const outDir = assertLandingPathSafe(positional[0] ? path.resolve(positional[0]) : path.join(root, "public", "landing"), root);
const pngDir = pngDirArg ? assertLandingPathSafe(path.resolve(pngDirArg), root) : null;

const ALL_SHOTS = [
  "notifications-opening",
  "notifications-wa-people",
  "notifications-ig-dms",
  "wrapped-opening",
  "wrapped-wa-night",
  "wrapped-gh-code",
  "passport-opening",
  "passport-rd-comments",
  "passport-coda-summary",
];
const shots = onlyArg ? onlyArg.split(",").map((s) => s.trim()).filter(Boolean) : ALL_SHOTS;

const tmp = mkdtempSync(path.join(tmpdir(), "wrapped-landing-"));
try {
  const demoDir = path.join(tmp, "demo");
  const tempPublic = path.join(tmp, "public");
  mkdirSync(demoDir, { recursive: true });
  mkdirSync(tempPublic, { recursive: true });

  execFileSync("uv", ["run", "python", "build_stats.py", "--demo", "--out", demoDir], { cwd: pipelineDir, stdio: "inherit" });

  cpSync(path.join(demoDir, "stats.json"), path.join(tempPublic, "stats.json"));
  if (existsSync(path.join(demoDir, "media"))) cpSync(path.join(demoDir, "media"), path.join(tempPublic, "media"), { recursive: true });
  for (const extra of ["sfx", "music-default", "cursor"]) {
    assertLandingPathSafe(path.join(root, "public", extra), root);
    const src = path.join(root, "public", extra);
    if (existsSync(src)) cpSync(src, path.join(tempPublic, extra), { recursive: true });
  }

  mkdirSync(outDir, { recursive: true });
  if (pngDir) mkdirSync(pngDir, { recursive: true });

  const serveUrl = await bundle({
    entryPoint: path.join(root, "remotion/index.ts"),
    publicDir: tempPublic,
    webpackOverride: (config) => {
      const c = enableTailwind(config);
      return { ...c, resolve: { ...c.resolve, alias: { ...c.resolve?.alias, "@": path.join(root, "src") } } };
    },
  });
  const chromiumOptions = { gl: process.env.WRAPPED_GL ?? "angle-egl" };
  const comps = await getCompositions(serveUrl, { chromiumOptions });

  for (const id of shots) {
    const comp = comps.find((c) => c.id === id);
    if (!comp) throw new Error(`Composition not found: ${id}`);
    const frame = comp.durationInFrames - 1;
    const rawPng = path.join(tmp, `${id}.png`);
    await renderStill({ composition: comp, serveUrl, output: rawPng, frame, scale: 0.5, chromiumOptions });
    if (pngDir) cpSync(rawPng, path.join(pngDir, `${id}.png`));
    const webp = path.join(outDir, `${id}.webp`);
    execFileSync("ffmpeg", ["-y", "-i", rawPng, "-q:v", "72", webp], { stdio: "inherit" });
    console.log(webp);
  }
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
