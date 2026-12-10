// Node smoke test for the self-hosted Pyodide runtime (bun run smoke:pyodide).
//
// Loads the staged runtime from web/public/pyodide/ via the `pyodide` npm
// package (type checking of the loader only — every file the runtime reads
// comes from the staged directory), loads the local wheels, unpacks
// py/wrapped.zip, builds a small synthetic /data tree in MEMFS and runs
// scan/candidates/build from wrapped.web. Prints counts only, never file
// contents or names from the synthetic tree beyond fixed stage labels.
// Works offline once the assets have been fetched (scripts/prepare-engine.mjs).

import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { BlobReader, BlobWriter, TextReader, ZipReader, ZipWriter } from "@zip.js/zip.js";
import { loadPyodide } from "pyodide";

const webDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const pyodideDir = path.join(webDir, "public", "pyodide");
const wrappedZipPath = path.join(webDir, "public", "py", "wrapped.zip");

if (!existsSync(path.join(pyodideDir, "pyodide.mjs")) || !existsSync(wrappedZipPath)) {
  console.error("[pyodide-smoke] staged assets missing — run `bun run build` (or node scripts/prepare-engine.mjs) first");
  process.exit(1);
}

async function makeZipBlob(entries) {
  const writer = new ZipWriter(new BlobWriter("application/zip"));
  for (const [name, content] of Object.entries(entries)) {
    await writer.add(name, new TextReader(content));
  }
  return writer.close();
}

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

// Small synthetic /data tree (all content invented here).
const chatZip = await makeZipBlob({
  "WhatsApp Chat with Synthetic Friend.txt":
    "1.03.2026, 09:05 - Synthetic Me: hello synthetic world\n1.03.2026, 09:06 - Synthetic Friend: hi there\n",
  "IMG-20260101-WA0001.jpg": "not-a-real-jpeg",
});
const chatBytes = new Uint8Array(await chatZip.arrayBuffer());
pyodide.FS.mkdirTree("/data/whatsapp/chats");
pyodide.FS.writeFile("/data/whatsapp/chats/WhatsApp Chat with Synthetic Friend.zip", chatBytes);
pyodide.FS.mkdirTree("/data/reddit/export");
pyodide.FS.writeFile("/data/reddit/export/comments.csv", "date,subreddit,body\n2026-01-03 10:00:00 UTC,python,hello world\n");
pyodide.FS.writeFile("/data/reddit/export/chat_history.csv", "created_at,username,channel_url\n2026-01-03 10:00:00 UTC,/u/SyntheticMe,/r/chat/1\n");
pyodide.FS.mkdirTree("/data/steam");
pyodide.FS.writeFile("/data/steam/purchases.txt", "12 Jan 2026\nSynthetic Game\nPurchase\n$19.99\n");

// Sanity: zip.js can read the synthetic chat zip back (central directory).
const reader = new ZipReader(new BlobReader(chatZip));
const entryCount = (await reader.getEntries()).length;
await reader.close();

const scan = JSON.parse(web.scan("/data"));
const candidates = JSON.parse(web.candidates("/data", JSON.stringify({ year: 2026, timezone: "UTC" })));
const cfg = {
  year: 2026,
  timezone: "Europe/Istanbul",
  language: "auto",
  anonymize_contacts: true,
  me: { whatsapp: [], instagram: [], reddit: "" },
};
const progressStages = [];
const built = JSON.parse(
  web.build("/data", JSON.stringify(cfg), "/out", (stage) => {
    progressStages.push(stage);
  }),
);
const mediaBytes = pyodide.FS.readFile(`/out/${built.media[0]}`, { encoding: null }).length;

const summary = {
  imports: { numpy: true, pillow: true, pyyaml: true, emoji: true },
  syntheticZipEntries: entryCount,
  scan: Object.fromEntries(
    Object.entries(scan).map(([platform, info]) => [platform, { status: info.status, detailKeys: Object.keys(info.detail).length }]),
  ),
  candidates: Object.fromEntries(Object.entries(candidates).map(([k, v]) => [k, v.length])),
  build: {
    statsSections: Object.keys(built.stats).length,
    warnings: built.warnings.length,
    media: built.media.length,
    mediaBytes,
    progressEvents: progressStages.length,
  },
};
console.log(JSON.stringify(summary));

// Hard checks so CI fails loudly on regressions.
const ready = Object.values(scan).filter((p) => p.status === "ready").length;
if (!importsOk || ready < 3 || candidates.whatsapp.length < 1 || built.media.length < 1 || mediaBytes < 1) {
  console.error("[pyodide-smoke] unexpected counts in summary above");
  process.exit(1);
}
console.log("[pyodide-smoke] OK");
