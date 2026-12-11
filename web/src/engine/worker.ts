// Pyodide worker: loads the self-hosted runtime + wheels from the same
// origin, unpacks py/wrapped.zip (the pipeline/wrapped package), applies
// layout plans into the virtual /data tree and calls wrapped.web.
//
// WhatsApp chat zips are mounted as-is via WORKERFS (the File objects are
// read lazily by Python's zipfile — never copied into Wasm memory).
// Everything else is written into MEMFS one entry at a time by layout.ts
// plans. No request ever leaves this origin: Pyodide, wheels and
// wrapped.zip are all served from the site itself.

import { BlobReader, BlobWriter, TextReader, ZipReader, ZipWriter, type Entry } from "@zip.js/zip.js";

import { VIRTUAL_DIRS, mountIdentityKey, planFiles, wrapMountFile, type LayoutOp, type LayoutPlan } from "./layout";
import type { WorkerRequest, WorkerResponse } from "./protocol";
import { collectGithubBlobsFromFile, keptGithubPath, mergeRepositoriesJson, type GithubBlob } from "./tar";
import type { BuildConfig, Candidates, PeopleCandidates, Platform, Progress, ScanResult, ScanNote } from "./types";
import { normalizeBuildWarnings } from "./warnings";

interface WorkerScopeLike {
  postMessage(message: WorkerResponse): void;
  addEventListener(type: "message", listener: (event: MessageEvent<WorkerRequest>) => void): void;
}
const scope = self as unknown as WorkerScopeLike;

interface PyodideLike {
  FS: {
    mkdirTree(path: string): void;
    mkdir(path: string): void;
    mount(fs: unknown, options: unknown, mountPoint: string): void;
    unmount(mountPoint: string): void;
    writeFile(path: string, data: Uint8Array): void;
    readFile(path: string): Uint8Array;
    filesystems: Record<string, unknown>;
  };
  loadPackage(names: string[]): Promise<unknown>;
  unpackArchive(buffer: Uint8Array, format: string, options?: { extractDir?: string }): void;
  runPython(code: string): unknown;
}

type LoadPyodide = (options: { indexURL: string }) => Promise<PyodideLike>;

const PLATFORM_KEYS: Platform[] = ["whatsapp", "instagram", "reddit", "google", "steam", "github"];
const EMOJI_WHEEL = "emoji-2.16.0-py3-none-any.whl";

let pyodide: PyodideLike | null = null;
// The wrapped.web module proxy (scan/candidates/people_candidates/build, JSON strings).
let webModule: {
  scan(dataDir: string): string;
  candidates(dataDir: string, cfgJson: string): string;
  people_candidates(dataDir: string, cfgJson: string): string;
  build(
    dataDir: string,
    cfgJson: string,
    outDir: string,
    progress?: (stage: string, fraction: number) => void,
  ): string;
} | null = null;
let indexURL = "";
let wrappedZipURL = "";
let ready = false;
let initPromise: Promise<void> | null = null;
let unrecognizedCumulative: string[] = [];
let rejectedCumulative: { name: string; reason: "encrypted-zip" }[] = [];
let whatsappMountFiles: File[] = [];
let whatsappMountNames = new Set<string>();
let whatsappMountIdentities = new Set<string>();
let whatsappMounted = false;
// GitHub archive staging: kept entries as Blobs (never copied into Wasm
// memory), mounted read-only at /data/github. One archive at a time.
let githubBlobs: GithubBlob[] = [];
let githubIdentity: string | null = null;
let githubSourceName = "";
let githubMounted = false;
let githubNotes: ScanNote[] = [];

function addGithubNote(note: ScanNote): void {
  const key = JSON.stringify(note);
  if (!githubNotes.some((n) => JSON.stringify(n) === key)) githubNotes.push(note);
}

function markUnrecognized(name: string): void {
  if (!unrecognizedCumulative.includes(name)) unrecognizedCumulative.push(name);
}

function send(message: WorkerResponse) {
  scope.postMessage(message);
}

function progress(id: number, stage: Progress["stage"], fraction: number) {
  const clamped = Math.min(1, Math.max(0, fraction));
  send({ type: "progress", id, progress: { stage, fraction: clamped } });
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

function ensureTrailingSlash(url: string): string {
  return url.endsWith("/") ? url : `${url}/`;
}

async function fetchBytes(url: string, label: string): Promise<Uint8Array> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed to load ${label} (HTTP ${res.status})`);
  return new Uint8Array(await res.arrayBuffer());
}

function mkdirParents(fs: PyodideLike["FS"], filePath: string) {
  const slash = filePath.lastIndexOf("/");
  if (slash <= 0) return;
  const dir = filePath.slice(0, slash);
  try {
    fs.mkdirTree(dir);
    return;
  } catch {
    // fall through to the manual walk
  }
  let current = "";
  for (const part of dir.split("/").filter(Boolean)) {
    current += `/${part}`;
    try {
      fs.mkdir(current);
    } catch {
      // already exists
    }
  }
}

async function initRuntime(id: number): Promise<void> {
  if (ready) return;
  if (initPromise) return initPromise;
  initPromise = (async () => {
    progress(id, "runtime", 0.05);
    const base = ensureTrailingSlash(indexURL);
    const mod = (await import(/* @vite-ignore */ `${base}pyodide.mjs`)) as { loadPyodide: LoadPyodide };
    pyodide = await mod.loadPyodide({ indexURL: base });
    progress(id, "runtime", 0.25);
    // Wheels come from the shipped (filtered) pyodide-lock.json next to the
    // runtime — same origin only, nothing is fetched from a CDN at runtime.
    await pyodide.loadPackage(["numpy", "pillow", "pyyaml", "tzdata"]);
    const purelib = String(pyodide.runPython("import sysconfig; sysconfig.get_paths()['purelib']"));
    const emojiBytes = await fetchBytes(`${base}${EMOJI_WHEEL}`, "emoji wheel");
    pyodide.unpackArchive(emojiBytes, "zip", { extractDir: purelib });
    progress(id, "runtime", 0.55);
    const wrappedZip = await fetchBytes(wrappedZipURL, "wrapped.zip");
    pyodide.FS.mkdirTree("/py");
    pyodide.unpackArchive(wrappedZip, "zip", { extractDir: "/py" });
    pyodide.runPython("import sys; sys.path.insert(0, '/py')");
    webModule = pyodide.runPython("import wrapped.web as _wrapped_web; _wrapped_web") as typeof webModule;
    pyodide.FS.mkdirTree("/data");
    pyodide.FS.mkdirTree("/out");
    ready = true;
    progress(id, "runtime", 0.95);
  })();
  try {
    await initPromise;
  } catch (err) {
    initPromise = null;
    throw err;
  }
}

async function synthZipFile(op: Extract<LayoutOp, { kind: "mount" }>): Promise<File> {
  const text = await op.source.text();
  const writer = new ZipWriter(new BlobWriter("application/zip"));
  await writer.add(op.txtEntryName ?? op.destName.replace(/\.zip$/i, ".txt"), new TextReader(text));
  const blob = await writer.close();
  return new File([blob], op.destName, { type: "application/zip" });
}

/** Zip repack of a GitHub export: kept entries out as Blobs, metadata merged. */
async function collectGithubBlobsFromZip(file: File): Promise<GithubBlob[]> {
  const reader = new ZipReader(new BlobReader(file));
  const blobs: GithubBlob[] = [];
  const metaTexts: string[] = [];
  try {
    const entries = await reader.getEntries({ filenameValidation: "tolerant" });
    for (const entry of entries) {
      if (entry.directory) continue;
      const canonical = keptGithubPath(entry.filename);
      if (!canonical) continue;
      const blob = await entry.getData(new BlobWriter());
      if (/^repositories_\d+\.json$/.test(canonical)) metaTexts.push(await blob.text());
      else blobs.push({ name: canonical, data: blob });
    }
  } finally {
    await reader.close();
  }
  if (metaTexts.length > 0) {
    blobs.unshift({
      name: "repositories_000001.json",
      data: new Blob([mergeRepositoriesJson(metaTexts)], { type: "application/json" }),
    });
  }
  return blobs;
}

function githubArchiveIdentity(source: File): string {
  return `${source.name}\u0000${source.size}\u0000${source.lastModified}`;
}

/**
 * Stage one GitHub archive (replacing any previously staged one). Tar
 * archives stream through DecompressionStream + the tar reader (tar.ts);
 * pack files accumulate as Blobs and are mounted via WORKERFS at
 * /data/github — never in Wasm memory. An archive that yields no kept
 * entries is reported as unrecognized and the previous staging is kept.
 */
async function applyGithubArchive(
  op: Extract<LayoutOp, { kind: "githubArchive" }>,
  onFileProgress: (fraction: number) => void,
): Promise<void> {
  const identity = githubArchiveIdentity(op.source);
  if (identity === githubIdentity && githubBlobs.length > 0) return; // cumulative re-plan of the same archive

  let staged: GithubBlob[];
  try {
    staged =
      op.format === "zip"
        ? await collectGithubBlobsFromZip(op.source)
        : await collectGithubBlobsFromFile(op.source, { onProgress: onFileProgress });
  } catch {
    markUnrecognized(op.source.name);
    return;
  }
  if (staged.length === 0) {
    markUnrecognized(op.source.name);
    return;
  }

  if (githubBlobs.length > 0 && githubIdentity !== identity) {
    addGithubNote({ code: "github-replaced", name: op.source.name, previous: githubSourceName });
  }
  githubBlobs = staged;
  githubIdentity = identity;
  githubSourceName = op.source.name;
  if (pyodide && githubMounted) {
    try {
      pyodide.FS.unmount(VIRTUAL_DIRS.github);
    } catch {
      // already unmounted
    }
    githubMounted = false;
  }
}

async function applyPlan(plan: LayoutPlan, id: number): Promise<void> {
  if (!pyodide) throw new Error("Pyodide runtime is not initialized");
  const fs = pyodide.FS;
  const readers = new Map<File, ZipReader<Blob>>();
  const entriesByFile = new Map<File, Promise<Entry[]>>();
  const entriesOf = (file: File) => {
    let cached = entriesByFile.get(file);
    if (!cached) {
      const reader = new ZipReader(new BlobReader(file));
      readers.set(file, reader);
      cached = reader.getEntries({ filenameValidation: "tolerant" });
      entriesByFile.set(file, cached);
    }
    return cached;
  };

  const total = Math.max(1, plan.ops.length);
  let done = 0;
  // Archives dropped by the planner (only the last GitHub archive in a
  // batch is used) get the same visible replacement note as a staged swap.
  const keptGithubOp = plan.ops.find((o) => o.kind === "githubArchive");
  if (keptGithubOp && plan.githubDropped) {
    for (const previous of plan.githubDropped) {
      addGithubNote({ code: "github-replaced", name: keptGithubOp.source.name, previous });
    }
  }
  try {
    for (const op of plan.ops) {
      if (op.kind === "mount") {
        // Skip a chat already mounted from an earlier cumulative batch;
        // otherwise wrap it under its planned destName so two same-named
        // uploads never hide each other in the WORKERFS mount.
        const identity = mountIdentityKey(op);
        if (!whatsappMountIdentities.has(identity)) {
          const file = op.synthFromTxt ? await synthZipFile(op) : op.source;
          whatsappMountFiles.push(wrapMountFile(file, op.destName, whatsappMountNames));
          whatsappMountIdentities.add(identity);
        }
      } else if (op.kind === "githubArchive") {
        await applyGithubArchive(op, (fraction) => progress(id, "files", (done + fraction) / total));
      } else if (op.kind === "copyFile") {
        mkdirParents(fs, op.destPath);
        fs.writeFile(op.destPath, new Uint8Array(await op.source.arrayBuffer()));
      } else if (op.kind === "extract") {
        const entries = await entriesOf(op.source);
        const entry = entries.find((e) => e.filename === op.entryName && !e.directory);
        if (!entry || entry.directory) throw new Error(`ZIP entry not found while extracting: ${op.entryName}`);
        const blob = await entry.getData(new BlobWriter());
        mkdirParents(fs, op.destPath);
        fs.writeFile(op.destPath, new Uint8Array(await blob.arrayBuffer()));
      } else {
        // placeholder: empty file, builders only count media by path/name
        mkdirParents(fs, op.destPath);
        fs.writeFile(op.destPath, new Uint8Array(0));
      }
      done++;
      progress(id, "files", done / total);
    }
  } finally {
    for (const reader of readers.values()) {
      try {
        await reader.close();
      } catch {
        // reader cleanup only
      }
    }
  }

  if (whatsappMountFiles.length) {
    fs.mkdirTree("/data/whatsapp/chats");
    if (whatsappMounted) {
      try {
        fs.unmount("/data/whatsapp/chats");
      } catch {
        whatsappMounted = false;
      }
    }
    // One WORKERFS mount exposing every chat zip by name; Python reads
    // them lazily through FileReaderSync-backed reads.
    fs.mount(fs.filesystems.WORKERFS, { files: [...whatsappMountFiles] }, "/data/whatsapp/chats");
    whatsappMounted = true;
  }
  if (githubBlobs.length) {
    fs.mkdirTree(VIRTUAL_DIRS.github);
    if (githubMounted) {
      try {
        fs.unmount(VIRTUAL_DIRS.github);
      } catch {
        githubMounted = false;
      }
    }
    // One WORKERFS mount of Blob entries: nested relative names create the
    // bare repo tree (a leading "/" would create an empty-named parent dir
    // and hide every file); Python's pure git reader reads packs by seek.
    fs.mount(
      fs.filesystems.WORKERFS,
      { blobs: githubBlobs.map((b) => ({ name: b.name, data: b.data })) },
      VIRTUAL_DIRS.github,
    );
    githubMounted = true;
  }
  progress(id, "files", 1);
}

function normalizeScan(raw: unknown): ScanResult["platforms"] {
  const parsed = (typeof raw === "string" ? JSON.parse(raw) : raw) as Record<string, unknown>;
  const out = {} as ScanResult["platforms"];
  for (const key of PLATFORM_KEYS) {
    const entry = parsed?.[key] as { status?: string; detail?: Record<string, unknown> } | undefined;
    const status = entry?.status === "ready" || entry?.status === "partial" ? entry.status : "missing";
    out[key] = { status, detail: (entry?.detail ?? {}) as ScanResult["platforms"][Platform]["detail"] };
  }
  return out;
}

async function scanNow(): Promise<ScanResult> {
  if (!webModule) throw new Error("wrapped.web is not loaded");
  return {
    platforms: normalizeScan(webModule.scan("/data")),
    unrecognized: [...unrecognizedCumulative],
    rejected: [...rejectedCumulative],
    ...(githubNotes.length ? { notes: githubNotes.map((n) => ({ ...n })) } : {}),
  };
}

function normalizeStage(stage: unknown): Progress["stage"] {
  const known: Progress["stage"][] = ["runtime", "files", "whatsapp", "instagram", "reddit", "google", "steam", "github", "overall", "done"];
  return known.includes(stage as Progress["stage"]) ? (stage as Progress["stage"]) : "overall";
}

async function buildNow(id: number, cfg: BuildConfig): Promise<WorkerResponse> {
  if (!pyodide || !webModule) throw new Error("Pyodide runtime is not initialized");
  try {
    pyodide.runPython("import shutil; shutil.rmtree('/out/media', ignore_errors=True); __import__('os').makedirs('/out', exist_ok=True)");
  } catch {
    pyodide.FS.mkdirTree("/out");
  }
  const raw = webModule.build("/data", JSON.stringify(cfg), "/out", (stage, fraction) => {
    progress(id, normalizeStage(stage), fraction);
  });
  const parsed = JSON.parse(raw) as { stats: unknown; warnings?: unknown; media?: string[] };
  const media: Record<string, Uint8Array> = {};
  for (const relPath of parsed.media ?? []) {
    const bytes = pyodide.FS.readFile(`/out/${relPath}`);
    media[relPath] = new Uint8Array(bytes);
  }
  progress(id, "done", 1);
  return { type: "build-result", id, stats: parsed.stats, warnings: normalizeBuildWarnings(parsed.warnings), media };
}

// FIFO queue: a build must never run concurrently with a pending addFiles
// (awaited ZIP reads in applyPlan would let the build start before the
// files land in /data and silently omit them from the stats).
let requestChain: Promise<void> = Promise.resolve();

async function handleMessage(msg: WorkerRequest): Promise<void> {
  const id = msg.id;
  try {
    switch (msg.type) {
      case "init": {
        indexURL = msg.indexURL;
        wrappedZipURL = msg.wrappedZipURL;
        await initRuntime(id);
        send({ type: "ready", id });
        return;
      }
      case "addFiles": {
        await initRuntime(id);
        const plan = await planFiles(msg.files);
        for (const name of plan.unrecognized) {
          if (!unrecognizedCumulative.includes(name)) unrecognizedCumulative.push(name);
        }
        for (const rej of plan.rejected) {
          if (!rejectedCumulative.some((r) => r.name === rej.name && r.reason === rej.reason)) rejectedCumulative.push(rej);
        }
        await applyPlan(plan, id);
        send({ type: "scan-result", id, scan: await scanNow() });
        return;
      }
      case "candidates": {
        await initRuntime(id);
        if (!webModule) throw new Error("wrapped.web is not loaded");
        const parsed = JSON.parse(webModule.candidates("/data", JSON.stringify(msg.cfg))) as Partial<Candidates>;
        send({
          type: "candidates-result",
          id,
          candidates: {
            whatsapp: parsed.whatsapp ?? [],
            instagram: parsed.instagram ?? [],
            reddit: parsed.reddit ?? [],
            github: parsed.github ?? [],
          },
        });
        return;
      }
      case "peopleCandidates": {
        await initRuntime(id);
        if (!webModule) throw new Error("wrapped.web is not loaded");
        const parsed = JSON.parse(
          webModule.people_candidates("/data", JSON.stringify(msg.cfg)),
        ) as Partial<PeopleCandidates>;
        send({
          type: "people-candidates-result",
          id,
          candidates: {
            whatsapp: parsed.whatsapp ?? [],
            instagram: parsed.instagram ?? [],
          },
        });
        return;
      }
      case "build": {
        await initRuntime(id);
        send(await buildNow(id, msg.cfg));
        return;
      }
      case "reset": {
        unrecognizedCumulative = [];
        rejectedCumulative = [];
        whatsappMountFiles = [];
        whatsappMountNames = new Set<string>();
        whatsappMountIdentities = new Set<string>();
        githubBlobs = [];
        githubIdentity = null;
        githubSourceName = "";
        githubNotes = [];
        if (pyodide && whatsappMounted) {
          try {
            pyodide.FS.unmount("/data/whatsapp/chats");
          } catch {
            // already unmounted
          }
          whatsappMounted = false;
        }
        if (pyodide && githubMounted) {
          try {
            pyodide.FS.unmount(VIRTUAL_DIRS.github);
          } catch {
            // already unmounted
          }
          githubMounted = false;
        }
        if (pyodide) {
          pyodide.runPython(
            "import shutil; shutil.rmtree('/data', ignore_errors=True); shutil.rmtree('/out', ignore_errors=True); __import__('os').makedirs('/data', exist_ok=True); __import__('os').makedirs('/out', exist_ok=True)",
          );
        }
        send({ type: "ready", id });
        return;
      }
    }
  } catch (err) {
    send({ type: "error", id, message: errorMessage(err) });
  }
}

scope.addEventListener("message", (event) => {
  const msg = event.data;
  if (!msg || typeof msg !== "object" || typeof msg.id !== "number") return;
  const run = () => handleMessage(msg);
  requestChain = requestChain.then(run, run);
});
