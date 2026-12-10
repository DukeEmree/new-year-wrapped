// Zip pipeline/wrapped/**/*.py into web/public/py/wrapped.zip (gitignored)
// so the Pyodide worker can unpack the single source of Python truth.
//
// pipeline/wrapped/web.py (the browser entry module) must exist: packaging
// always uses the real module and hard-fails loudly if it is missing —
// there is no dev-stub fallback.

import { mkdirSync, readFileSync, readdirSync, renameSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const webDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const repoRoot = path.resolve(webDir, "..");
const wrappedDir = path.join(repoRoot, "pipeline", "wrapped");
const outPath = path.join(webDir, "public", "py", "wrapped.zip");

// --- minimal stored-ZIP writer (deterministic timestamps, no compression) ---
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function zipStore(entries) {
  const local = [];
  const central = [];
  let offset = 0;
  const dosTime = 0;
  const dosDate = ((2026 - 1980) << 9) | (1 << 5) | 1; // 2026-01-01, fixed
  for (const { name, data } of entries) {
    const nameBuf = Buffer.from(name, "utf8");
    const crc = crc32(data);
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0);
    lh.writeUInt16LE(20, 4);
    lh.writeUInt16LE(0x800, 6); // UTF-8 filename flag
    lh.writeUInt16LE(0, 8); // store
    lh.writeUInt16LE(dosTime, 10);
    lh.writeUInt16LE(dosDate, 12);
    lh.writeUInt32LE(crc, 14);
    lh.writeUInt32LE(data.length, 18);
    lh.writeUInt32LE(data.length, 22);
    lh.writeUInt16LE(nameBuf.length, 26);
    lh.writeUInt16LE(0, 28);
    local.push(lh, nameBuf, data);

    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0);
    ch.writeUInt16LE(20, 4);
    ch.writeUInt16LE(20, 6);
    ch.writeUInt16LE(0x800, 8);
    ch.writeUInt16LE(0, 10);
    ch.writeUInt16LE(dosTime, 12);
    ch.writeUInt16LE(dosDate, 14);
    ch.writeUInt32LE(crc, 16);
    ch.writeUInt32LE(data.length, 20);
    ch.writeUInt32LE(data.length, 24);
    ch.writeUInt16LE(nameBuf.length, 28);
    ch.writeUInt32LE(offset, 42);
    central.push(ch, nameBuf);
    offset += lh.length + nameBuf.length + data.length;
  }
  const cd = Buffer.concat(central);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(cd.length, 12);
  eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...local, cd, eocd]);
}

function collectPythonFiles() {
  const files = [];
  const walk = (dir) => {
    for (const name of readdirSync(dir).sort()) {
      if (name === "__pycache__") continue;
      const full = path.join(dir, name);
      if (statSync(full).isDirectory()) walk(full);
      else if (name.endsWith(".py")) files.push(full);
    }
  };
  walk(wrappedDir);
  return files;
}

export function buildWrappedZip() {
  const realWebPy = path.join(wrappedDir, "web.py");
  const webPyExists = (() => {
    try {
      return statSync(realWebPy).isFile();
    } catch {
      return false;
    }
  })();
  if (!webPyExists) {
    throw new Error("[wrapped-py] pipeline/wrapped/web.py is missing — refusing to build wrapped.zip without the real browser entry module");
  }
  console.log("[wrapped-py] using pipeline/wrapped/web.py");

  const entries = collectPythonFiles().map((full) => ({
    name: `wrapped/${path.relative(wrappedDir, full).split(path.sep).join("/")}`,
    data: readFileSync(full),
  }));
  entries.sort((a, b) => a.name.localeCompare(b.name));

  mkdirSync(path.dirname(outPath), { recursive: true });
  const zip = zipStore(entries);
  const tmp = `${outPath}.tmp`;
  writeFileSync(tmp, zip);
  renameSync(tmp, outPath);
  console.log(`[wrapped-py] wrote web/public/py/wrapped.zip (${entries.length} entries, ${zip.length} bytes, web.py source: pipeline/wrapped/web.py)`);
  return { outPath, entries: entries.length, bytes: zip.length };
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isMain) {
  try {
    buildWrappedZip();
  } catch (err) {
    console.error(err.message);
    process.exit(1);
  }
}
