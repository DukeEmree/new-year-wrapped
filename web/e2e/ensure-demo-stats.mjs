/**
 * Ensure web/public/stats.json exists before the production build/e2e run.
 *
 * On a clean checkout there is no stats.json (it is gitignored), so the
 * #/demo route and the video-e2e duration helper have nothing to load.
 * Generate the synthetic demo stats in that case only. An existing
 * stats.json is NEVER overwritten -- it may be the developer's real stats.
 */
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const e2eDir = path.dirname(fileURLToPath(import.meta.url));
const webDir = path.resolve(e2eDir, "..");
const pipelineDir = path.resolve(webDir, "..", "pipeline");
const publicDir = path.join(webDir, "public");
const statsPath = path.join(publicDir, "stats.json");

if (existsSync(statsPath)) {
  console.log(`[e2e] ${statsPath} already exists; leaving it untouched.`);
} else {
  console.log(`[e2e] ${statsPath} missing; generating synthetic demo stats...`);
  execFileSync("uv", ["run", "python", "build_stats.py", "--demo", "--out", publicDir], { cwd: pipelineDir, stdio: "inherit" });
  if (!existsSync(statsPath)) throw new Error(`[e2e] demo generation did not create ${statsPath}`);
}
