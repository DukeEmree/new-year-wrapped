// Fetch, verify (sha256) and stage a self-hosted Pyodide runtime.
//
// Pinned sources — never "latest":
//  - core runtime: github.com/pyodide/pyodide release 0.28.3,
//    asset pyodide-core-0.28.3.tar.bz2 (also the source of pyodide-lock.json)
//  - wheels (numpy / pillow / pyyaml / tzdata): the exact files named in that release's
//    lock file, fetched from Pyodide's official CDN mirror and verified
//    against the lock file's sha256 pins below. If the CDN copy is
//    unavailable the script falls back to extracting the same wheels from
//    the full GitHub release tarball pyodide-0.28.3.tar.bz2 (sha-pinned).
//  - emoji: pinned PyPI wheel (pure python, not in the Pyodide lock file)
//
// Downloads are cached under node_modules/.cache/pyodide/ so rebuilds are
// offline. Output (web/public/pyodide/, gitignored) contains only the core
// runtime files, a lock file filtered to the shipped wheels, and the wheels.

import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream, createWriteStream, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { cp, rename, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export const PYODIDE_VERSION = "0.28.3";

const CORE_TARBALL_URL = `https://github.com/pyodide/pyodide/releases/download/${PYODIDE_VERSION}/pyodide-core-${PYODIDE_VERSION}.tar.bz2`;
const CORE_TARBALL_SHA256 = "46fd28bfacd5b78333d73f171412cc992a2cab2332b067e4d2181fd255cca730";
const FULL_TARBALL_URL = `https://github.com/pyodide/pyodide/releases/download/${PYODIDE_VERSION}/pyodide-${PYODIDE_VERSION}.tar.bz2`;
const FULL_TARBALL_SHA256 = "7dcaae6d3f15986a09f0f9e6c4713a0c0f24bff0c90c74e85a81723f1bc60940";

const CORE_FILES = ["pyodide.js", "pyodide.mjs", "pyodide.asm.js", "pyodide.asm.wasm", "python_stdlib.zip", "pyodide-lock.json"];

// sha256 values are the ones recorded in the 0.28.3 pyodide-lock.json.
export const LOCK_WHEELS = [
  { name: "numpy", file: "numpy-2.2.5-cp313-cp313-pyodide_2025_0_wasm32.whl", sha256: "3db3c4f3e0448f4d62a85c262692f1260ccd8a91335442bd2442f21ffeddb558" },
  { name: "pillow", file: "pillow-11.3.0-cp313-cp313-pyodide_2025_0_wasm32.whl", sha256: "52984112ca668d60291a7868011a04d66baf526d27e5eaef0a8a16e7ef22ab6c" },
  { name: "pyyaml", file: "pyyaml-6.0.2-cp313-cp313-pyodide_2025_0_wasm32.whl", sha256: "02c517acb78aa37b1ae95c964442f5f77ddf217ab8f76c1422fca52ffe4cb784" },
  { name: "tzdata", file: "tzdata-2025.2-py2.py3-none-any.whl", sha256: "2106b3c5034e0c2ecc1c320f167a3c69f544493f113a3a6ca01df5b1d9fcf5d3" },
];

export const EMOJI_WHEEL = {
  name: "emoji",
  file: "emoji-2.16.0-py3-none-any.whl",
  url: "https://files.pythonhosted.org/packages/fd/8a/75e3177f374877b19dd3112820b071836ad1100f9f58424630b4783519bc/emoji-2.16.0-py3-none-any.whl",
  sha256: "c4230d80640def9071599ff56b1b5950fe13a2a94c0da98c5deab12431b24330",
};

const CDN_BASE = `https://cdn.jsdelivr.net/pyodide/v${PYODIDE_VERSION}/full/`;

const webDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function sha256File(file) {
  return new Promise((resolve, reject) => {
    const hash = createHash("sha256");
    const stream = createReadStream(file);
    stream.on("data", (chunk) => hash.update(chunk));
    stream.on("end", () => resolve(hash.digest("hex")));
    stream.on("error", reject);
  });
}

async function download(url, dest, sha256, label) {
  if (existsSync(dest) && (await sha256File(dest)) === sha256) {
    console.log(`[pyodide-assets] cache hit ${label}`);
    return;
  }
  console.log(`[pyodide-assets] fetching ${label} from ${url}`);
  const tmp = `${dest}.tmp`;
  const res = await fetch(url, { redirect: "follow" });
  if (!res.ok || !res.body) throw new Error(`download failed for ${label}: HTTP ${res.status}`);
  await new Promise((resolve, reject) => {
    const out = createWriteStream(tmp);
    const reader = res.body.getReader();
    (async () => {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        out.write(value);
      }
      out.end();
      out.on("finish", resolve);
      out.on("error", reject);
    })().catch(reject);
  });
  const actual = await sha256File(tmp);
  if (actual !== sha256) {
    rmSync(tmp, { force: true });
    throw new Error(`sha256 mismatch for ${label}: expected ${sha256}, got ${actual}`);
  }
  await rename(tmp, dest);
  console.log(`[pyodide-assets] verified ${label} sha256 ok`);
}

function extractTarBz2(archive, destDir, members) {
  mkdirSync(destDir, { recursive: true });
  const tar = spawnSync("tar", ["-xjf", archive, "-C", destDir, ...members], { stdio: "inherit" });
  if (tar.status === 0) return;
  // Fallback where no GNU/BSD tar with bzip2 is available.
  const py = spawnSync(
    "python3",
    [
      "-c",
      "import sys,tarfile; tf=tarfile.open(sys.argv[1],'r:bz2'); [tf.extract(m,sys.argv[2]) for m in sys.argv[3:]]",
      archive,
      destDir,
      ...members,
    ],
    { stdio: "inherit" },
  );
  if (py.status !== 0) throw new Error(`could not extract ${path.basename(archive)} (need tar with bzip2 or python3)`);
}

function filteredLock(lock) {
  const wanted = new Set(LOCK_WHEELS.map((w) => w.name));
  const packages = {};
  const queue = [...wanted];
  while (queue.length) {
    const name = queue.shift();
    const pkg = lock.packages[name];
    if (!pkg) throw new Error(`pyodide-lock.json has no package ${name}`);
    if (packages[name]) continue;
    // Cross-check the pinned wheel sha256 against the lock file itself.
    const wheel = LOCK_WHEELS.find((w) => w.name === name);
    if (wheel && (pkg.file_name !== wheel.file || pkg.sha256 !== wheel.sha256)) {
      throw new Error(`lock pin mismatch for ${name}: ${pkg.file_name} ${pkg.sha256}`);
    }
    packages[name] = pkg;
    for (const dep of pkg.depends ?? []) if (!packages[dep]) queue.push(dep);
  }
  return { info: lock.info, packages };
}

async function wheelFromFullTarball(cacheDir, wheelFile) {
  const tarball = path.join(cacheDir, `pyodide-${PYODIDE_VERSION}.tar.bz2`);
  await download(FULL_TARBALL_URL, tarball, FULL_TARBALL_SHA256, `pyodide-${PYODIDE_VERSION}.tar.bz2`);
  const destDir = path.join(cacheDir, "full-extracted");
  extractTarBz2(tarball, destDir, [`pyodide/${wheelFile}`]);
  const src = path.join(destDir, "pyodide", wheelFile);
  if (!existsSync(src)) throw new Error(`wheel ${wheelFile} not found in full tarball`);
  return src;
}

export async function preparePyodideAssets() {
  const cacheDir = path.join(webDir, "node_modules", ".cache", "pyodide");
  mkdirSync(path.join(cacheDir, "wheels"), { recursive: true });

  // Core runtime from the GitHub release tarball.
  const coreTar = path.join(cacheDir, `pyodide-core-${PYODIDE_VERSION}.tar.bz2`);
  await download(CORE_TARBALL_URL, coreTar, CORE_TARBALL_SHA256, path.basename(coreTar));
  const coreDir = path.join(cacheDir, "core");
  if (!CORE_FILES.every((f) => existsSync(path.join(coreDir, "pyodide", f)))) {
    extractTarBz2(coreTar, coreDir, ["pyodide"]);
  }
  const extracted = path.join(coreDir, "pyodide");
  const lock = JSON.parse(readFileSync(path.join(extracted, "pyodide-lock.json"), "utf8"));
  const slimLock = filteredLock(lock);

  // Wheels named by the lock file (CDN mirror, sha-verified; GitHub full
  // tarball as fallback).
  const wheelPaths = [];
  for (const wheel of LOCK_WHEELS) {
    const dest = path.join(cacheDir, "wheels", wheel.file);
    try {
      await download(`${CDN_BASE}${wheel.file}`, dest, wheel.sha256, wheel.file);
    } catch (err) {
      console.warn(`[pyodide-assets] CDN fetch for ${wheel.file} failed (${err.message}); falling back to GitHub full tarball`);
      const src = await wheelFromFullTarball(cacheDir, wheel.file);
      await cp(src, dest);
      if ((await sha256File(dest)) !== wheel.sha256) throw new Error(`sha256 mismatch for ${wheel.file} from full tarball`);
    }
    wheelPaths.push(dest);
  }

  const emojiDest = path.join(cacheDir, "wheels", EMOJI_WHEEL.file);
  await download(EMOJI_WHEEL.url, emojiDest, EMOJI_WHEEL.sha256, EMOJI_WHEEL.file);
  wheelPaths.push(emojiDest);

  // Stage the shipped tree.
  const outDir = path.join(webDir, "public", "pyodide");
  rmSync(outDir, { recursive: true, force: true });
  mkdirSync(outDir, { recursive: true });
  for (const file of CORE_FILES) {
    if (file === "pyodide-lock.json") continue;
    await cp(path.join(extracted, file), path.join(outDir, file));
  }
  await cp(path.join(cacheDir, "wheels", EMOJI_WHEEL.file), path.join(outDir, EMOJI_WHEEL.file));
  for (const wheel of LOCK_WHEELS) await cp(path.join(cacheDir, "wheels", wheel.file), path.join(outDir, wheel.file));
  writeFileSync(path.join(outDir, "pyodide-lock.json"), JSON.stringify(slimLock));

  let total = 0;
  const lines = [];
  for (const name of [...CORE_FILES, ...LOCK_WHEELS.map((w) => w.file), EMOJI_WHEEL.file]) {
    const { size } = await stat(path.join(outDir, name));
    total += size;
    lines.push(`  ${name} ${(size / 1024 / 1024).toFixed(2)} MiB`);
  }
  console.log(`[pyodide-assets] Pyodide ${PYODIDE_VERSION} (Python ${slimLock.info.python}) staged at web/public/pyodide/`);
  console.log(lines.join("\n"));
  console.log(`[pyodide-assets] total shipped size ${(total / 1024 / 1024).toFixed(2)} MiB (${total} bytes)`);
  return { outDir, totalBytes: total, lockInfo: slimLock.info };
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isMain) {
  preparePyodideAssets().catch((err) => {
    console.error(`[pyodide-assets] ${err.message}`);
    process.exit(1);
  });
}
