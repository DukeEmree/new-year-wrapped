// `bun run dev` / `bun run build` entry point: stage self-hosted Pyodide
// assets, then package the Python pipeline. Both steps are cached/hash
// checked and are no-ops (apart from re-staging outputs) on rebuilds.
import { preparePyodideAssets } from "./pyodide-assets.mjs";
import { buildWrappedZip } from "./wrapped-py.mjs";

try {
  await preparePyodideAssets();
  buildWrappedZip();
} catch (err) {
  console.error(`[prepare-engine] ${err.message}`);
  process.exit(1);
}
