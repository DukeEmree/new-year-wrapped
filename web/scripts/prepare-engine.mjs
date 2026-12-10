// `bun run dev` / `bun run build` entry point: stage self-hosted Pyodide
// assets, synthesize the default film track, then package the Python
// pipeline. All steps are cached/hash checked and are no-ops (apart from
// re-staging outputs) on rebuilds.
import { prepareDefaultMusic } from "./default-music.mjs";
import { preparePyodideAssets } from "./pyodide-assets.mjs";
import { buildWrappedZip } from "./wrapped-py.mjs";

try {
  await preparePyodideAssets();
  await prepareDefaultMusic();
  buildWrappedZip();
} catch (err) {
  console.error(`[prepare-engine] ${err.message}`);
  process.exit(1);
}
