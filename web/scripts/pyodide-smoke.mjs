// Node smoke test for the self-hosted Pyodide runtime (bun run smoke:pyodide).
//
// Loads the staged runtime from web/public/pyodide/ via the `pyodide` npm
// package (type checking of the loader only — every file the runtime reads
// comes from the staged directory), loads the local wheels, unpacks
// py/wrapped.zip, then runs the REAL pipeline/wrapped/web.py end to end on
// lane A's synthetic raw fixtures (pipeline/tests/fixtures_raw.py):
// generate raw exports -> extract to the CLI data/ layout -> load that tree
// into Pyodide MEMFS at /data -> scan/candidates/build -> validate the
// resulting stats against the strict Zod schema (web/src/stats.ts) in Node.
// Prints counts only, never fixture contents or names.
// Works offline once the assets have been fetched (scripts/prepare-engine.mjs).

import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { loadPyodide } from "pyodide";

const webDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const repoRoot = path.resolve(webDir, "..");
const pipelineDir = path.join(repoRoot, "pipeline");
const pyodideDir = path.join(webDir, "public", "pyodide");
const wrappedZipPath = path.join(webDir, "public", "py", "wrapped.zip");

if (!existsSync(path.join(pyodideDir, "pyodide.mjs")) || !existsSync(wrappedZipPath)) {
  console.error("[pyodide-smoke] staged assets missing — run `bun run build` (or node scripts/prepare-engine.mjs) first");
  process.exit(1);
}

// --- Generate lane-A raw fixtures and expand them into the CLI data/ layout ---
const tmpRoot = mkdtempSync(path.join(tmpdir(), "wrapped-pyodide-smoke-"));
const rawDir = path.join(tmpRoot, "raw");
const dataDir = path.join(tmpRoot, "data");

function runUvPython(args, label) {
  const res = spawnSync("uv", ["run", "python", ...args], { cwd: pipelineDir, encoding: "utf8" });
  if (res.error) throw new Error(`[pyodide-smoke] failed to launch uv for ${label}: ${res.error.message}`);
  if (res.status !== 0) {
    throw new Error(`[pyodide-smoke] ${label} failed (exit ${res.status}): ${(res.stderr || res.stdout || "").trim().slice(-500)}`);
  }
  return res.stdout;
}

try {
  runUvPython(["-m", "tests.fixtures_raw", rawDir], "generate fixtures");
  runUvPython(
    ["-c", "import sys; from tests.fixtures_raw import extract_to_cli_data; extract_to_cli_data(sys.argv[1], sys.argv[2])", rawDir, dataDir],
    "extract fixtures to CLI layout",
  );
} catch (err) {
  rmSync(tmpRoot, { recursive: true, force: true });
  throw err;
}

/** Recursively list files under dir as paths relative to dir. */
function walkFiles(dir, base = dir, out = []) {
  for (const name of readdirSync(dir).sort()) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) walkFiles(full, base, out);
    else out.push(path.relative(base, full).split(path.sep).join("/"));
  }
  return out;
}

const dataFiles = walkFiles(dataDir);

const indexURL = `${pyodideDir}${path.sep}`;
// Node-only shim: web/package.json is "type": "module", which would make
// Node treat the CommonJS pyodide.asm.js as ESM. A transient package.json
// next to the staged runtime fixes the module scope for this process; it
// is removed right after load (browsers ignore it entirely).
const markerPath = path.join(pyodideDir, "package.json");
const markerExisted = existsSync(markerPath);
if (!markerExisted) writeFileSync(markerPath, '{"type":"commonjs"}\n');
let pyodide;
try {
  pyodide = await loadPyodide({ indexURL });
} finally {
  if (!markerExisted) rmSync(markerPath, { force: true });
}

await pyodide.loadPackage(["numpy", "pillow", "pyyaml", "tzdata"]);

// emoji is a plain PyPI wheel (not in the Pyodide lock file): unpack into
// site-packages, same as the browser worker does.
const purelib = pyodide.runPython("import sysconfig; sysconfig.get_paths()['purelib']");
const emojiWheel = new Uint8Array(readFileSync(path.join(pyodideDir, "emoji-2.16.0-py3-none-any.whl")));
pyodide.unpackArchive(emojiWheel, "zip", { extractDir: purelib });

const importVersions = pyodide.runPython(
  "import numpy, PIL, yaml, emoji; f\"{numpy.__version__}|{PIL.__version__}|{yaml.safe_load('a: 1')['a']}|{len(emoji.emoji_list('a😀'))}\"",
);
const importsOk = importVersions.split("|").length === 4 && importVersions.endsWith("|1|1");
if (!importsOk) throw new Error("numpy/PIL/yaml/emoji import check failed");

// Unpack the pipeline package exactly like the worker does.
pyodide.FS.mkdirTree("/py");
pyodide.unpackArchive(new Uint8Array(readFileSync(wrappedZipPath)), "zip", { extractDir: "/py" });
pyodide.runPython("import sys; sys.path.insert(0, '/py')");
const web = pyodide.runPython("import wrapped.web as w; w");

// Load the fixture CLI tree into MEMFS at /data (mirrors the worker layout).
for (const rel of dataFiles) {
  const dest = `/data/${rel}`;
  const slash = dest.lastIndexOf("/");
  if (slash > 0) pyodide.FS.mkdirTree(dest.slice(0, slash));
  pyodide.FS.writeFile(dest, new Uint8Array(readFileSync(path.join(dataDir, rel))));
}
pyodide.FS.mkdirTree("/out");

const scan = JSON.parse(web.scan("/data"));
const candidates = JSON.parse(web.candidates("/data", JSON.stringify({ year: 2026, timezone: "UTC" })));
const peopleCandidates = JSON.parse(
  web.people_candidates(
    "/data",
    JSON.stringify({
      year: 2026,
      timezone: "UTC",
      me: {
        whatsapp: candidates.whatsapp?.[0] ? [candidates.whatsapp[0]] : [],
        instagram: candidates.instagram?.[0] ? [candidates.instagram[0]] : [],
        reddit: "",
        github: candidates.github?.[0] ? [candidates.github[0]] : [],
      },
    }),
  ),
);
const cfg = {
  year: 2026,
  timezone: "UTC",
  language: "auto",
  anonymize_contacts: true,
  me: {
    whatsapp: candidates.whatsapp?.[0] ? [candidates.whatsapp[0]] : [],
    instagram: candidates.instagram?.[0] ? [candidates.instagram[0]] : [],
    reddit: candidates.reddit?.[0] ?? "",
    github: candidates.github?.[0] ? [candidates.github[0]] : [],
  },
};
// Link the top direct chats from both platforms (same fixture person) so the
// smoke build also exercises the people merge under Pyodide.
if (peopleCandidates.whatsapp?.[0] && peopleCandidates.instagram?.[0]) {
  cfg.people = [
    {
      whatsapp: peopleCandidates.whatsapp[0].name,
      instagram: peopleCandidates.instagram[0].others,
      instagram_threads: [peopleCandidates.instagram[0].folder],
    },
  ];
}
const progressStages = [];
const built = JSON.parse(
  web.build("/data", JSON.stringify(cfg), "/out", (stage, fraction) => {
    progressStages.push({ stage, fraction, atMs: Date.now() });
  }),
);
// Time spent inside the github stage (between its start progress event and
// the overall stage's) — the pure-Python reader running under Pyodide.
const githubStageAt = progressStages.find((s) => s.stage === "github")?.atMs;
const overallStageAt = progressStages.find((s) => s.stage === "overall")?.atMs;
const githubBuildMs =
  githubStageAt !== undefined && overallStageAt !== undefined ? overallStageAt - githubStageAt : null;
rmSync(tmpRoot, { recursive: true, force: true });

// Every listed media path must exist (non-empty) under /out.
let mediaOk = built.media.length >= 1;
let mediaBytesTotal = 0;
for (const rel of built.media) {
  try {
    const bytes = pyodide.FS.readFile(`/out/${rel}`, { encoding: null }).length;
    mediaBytesTotal += bytes;
    if (bytes < 1) mediaOk = false;
  } catch {
    mediaOk = false;
  }
}
const stickerPaths = built.stats?.whatsapp?.totals?.top_stickers?.map((s) => s.path) ?? [];
const stickersListed = stickerPaths.length >= 1 && stickerPaths.every((p) => built.media.includes(p));

// Validate stats with the strict Zod schema (web/src/stats.ts) in Node.
// Node >= 23 strips types natively; on older Node fall back to a bun-built
// temp bundle of the schema module.
async function validateWithZod(stats) {
  const schemaTs = path.join(webDir, "src", "stats.ts");
  try {
    const mod = await import(pathToFileURL(schemaTs).href);
    mod.StatsSchema.parse(stats);
    return true;
  } catch (err) {
    if (err && typeof err === "object" && "issues" in err) throw err; // real schema failure
    const bundleDir = mkdtempSync(path.join(tmpdir(), "wrapped-stats-schema-"));
    try {
      const out = path.join(bundleDir, "stats.mjs");
      execFileSync("bun", ["build", schemaTs, "--target=node", "--format=esm", `--outfile=${out}`], { stdio: "pipe" });
      const mod = await import(pathToFileURL(out).href);
      mod.StatsSchema.parse(stats);
      return true;
    } finally {
      rmSync(bundleDir, { recursive: true, force: true });
    }
  }
}
let schemaOk = false;
try {
  schemaOk = await validateWithZod(built.stats);
} catch (err) {
  console.error(`[pyodide-smoke] stats.json failed Zod validation: ${err instanceof Error ? err.message.slice(0, 800) : String(err)}`);
}

const sections = {
  whatsapp: built.stats.whatsapp !== null,
  instagram: built.stats.instagram !== null,
  reddit: built.stats.reddit !== null,
  youtube: built.stats.youtube !== null,
  google: built.stats.google !== null,
  steam: built.stats.steam !== null,
  github: built.stats.github !== null,
};

const summary = {
  imports: { numpy: true, pillow: true, pyyaml: true, emoji: true },
  fixtureFiles: dataFiles.length,
  scan: Object.fromEntries(
    Object.entries(scan).map(([platform, info]) => [platform, { status: info.status, detailKeys: Object.keys(info.detail).length }]),
  ),
  candidates: Object.fromEntries(Object.entries(candidates).map(([k, v]) => [k, v.length])),
  peopleCandidates: Object.fromEntries(Object.entries(peopleCandidates).map(([k, v]) => [k, v.length])),
  peopleMerged:
    built.stats?.overall?.top_people?.some(
      (row) => row.platforms?.whatsapp > 0 && row.platforms?.instagram > 0,
    ) ?? false,
  build: {
    sections,
    warnings: built.warnings.length,
    media: built.media.length,
    mediaBytes: mediaBytesTotal,
    stickersListed,
    schemaValid: schemaOk,
    progressEvents: progressStages.length,
    progressLast: progressStages.at(-1) ?? null,
    githubBuildMs,
  },
};
console.log(JSON.stringify(summary));

// Hard checks so CI fails loudly on regressions.
const ready = Object.values(scan).filter((p) => p.status === "ready").length;
const allSections =
  sections.whatsapp && sections.instagram && sections.reddit && (sections.youtube || sections.google) && sections.steam && sections.github;
if (
  !importsOk ||
  ready < 6 ||
  candidates.whatsapp.length < 1 ||
  candidates.github.length < 1 ||
  peopleCandidates.whatsapp.length < 1 ||
  peopleCandidates.instagram.length < 1 ||
  !summary.peopleMerged ||
  !allSections ||
  !mediaOk ||
  !stickersListed ||
  !schemaOk
) {
  console.error("[pyodide-smoke] unexpected counts in summary above");
  process.exit(1);
}
console.log("[pyodide-smoke] OK");
