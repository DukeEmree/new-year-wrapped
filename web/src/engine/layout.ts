// File classification + virtual /data layout for the browser engine.
//
// Pure planning: given the user's Files, produce the operations the worker
// must apply inside Pyodide to recreate the CLI `data/` layout the Python
// builders expect (see docs/DATA_EXPORT.md and pipeline/wrapped/doctor.py):
//
//   whatsapp  -> mount chat ZIPs as-is at /data/whatsapp/chats/<name>.zip
//                (WORKERFS, no copy; whatsapp/build.py opens them lazily)
//                A loose chat .txt is wrapped in an in-memory zip first,
//                because load_chats() only accepts *.zip files.
//   instagram -> /data/instagram/export/...   (entries under the zip root
//                that contains your_instagram_activity/)
//   reddit    -> /data/reddit/export/<csv>     (known GDPR csvs flattened)
//   google    -> /data/google/export/Takeout/... (entries after the Takeout
//                segment; several split takeout-*.zip parts merge here)
//                Google Photos sidecars -> /data/google/photos/...
//   steam     -> /data/steam/<name>.txt
//   github    -> one "Export account data" archive at a time (.tar.gz as
//                downloaded, or a .zip repack of the same tree); the worker
//                streams it, keeps repositories_*.json + the bare repos'
//                HEAD/packed-refs/refs/pack+loose objects as Blobs and
//                mounts them read-only at /data/github (see tar.ts)
//
// Text entries (.json/.html/.htm/.csv/.txt) are extracted with real
// content; every other entry becomes an empty placeholder file at the same
// path — the builders for these platforms only count media by name.
//
// ZIP central directories are read with zip.js over a BlobReader, so only
// the directory and extracted entries are ever materialized — never a
// whole multi-hundred-MB archive via arrayBuffer().

import { hasSteamTransaction } from "./steamSniff";
import { BlobReader, ZipReader, type Entry } from "@zip.js/zip.js";

import { isGithubTarName, keptGithubPath, sniffGithubTar } from "./tar";
import type { Platform } from "./types";

export const VIRTUAL_DIRS = {
  whatsappChats: "/data/whatsapp/chats",
  instagramExport: "/data/instagram/export",
  redditExport: "/data/reddit/export",
  googleExport: "/data/google/export",
  googlePhotos: "/data/google/photos",
  steam: "/data/steam",
  github: "/data/github",
} as const;

export const TEXT_EXTENSIONS = new Set([".json", ".html", ".htm", ".csv", ".txt"]);

export type LayoutOp =
  | {
      kind: "mount";
      platform: "whatsapp";
      source: File;
      /** Directory inside Pyodide the file appears in (WORKERFS mount point). */
      mountDir: string;
      /** File name inside mountDir. */
      destName: string;
      /** Loose chat .txt: worker first wraps it in an in-memory zip. */
      synthFromTxt: boolean;
      txtEntryName?: string;
    }
  | { kind: "extract"; platform: Platform; source: File; entryName: string; destPath: string }
  | { kind: "placeholder"; platform: Platform; source: File; entryName: string; destPath: string }
  | { kind: "copyFile"; platform: "steam"; source: File; destPath: string }
  /** One GitHub archive (tar as downloaded, or zip repack); worker streams it into Blob mounts. */
  | { kind: "githubArchive"; platform: "github"; source: File; format: "tar" | "zip" };

/** A file that was recognized but cannot be used, with the reason. */
export type RejectedFile = { name: string; reason: "encrypted-zip" };

export type LayoutPlan = {
  ops: LayoutOp[];
  /** File names that could not be assigned to any platform. */
  unrecognized: string[];
  /** Files rejected with a reason (e.g. encrypted archives); the rest of the batch still plans. */
  rejected: RejectedFile[];
  /** Platforms with at least one recognized input file. */
  platforms: Record<Platform, boolean>;
  /** Earlier GitHub archives dropped because only the last one in a batch is used. */
  githubDropped: string[];
};

const REDDIT_CSVS = new Set([
  "comments.csv",
  "posts.csv",
  "comment_votes.csv",
  "post_votes.csv",
  "chat_history.csv",
  "subscribed_subreddits.csv",
  "saved_posts.csv",
]);

const PHOTOS_SEGMENTS = new Set(["Google Photos", "Google Fotoğraflar"]);

// Android: "1.03.2026 09:05 - Sender: msg" / iOS: "[01.03.2026, 09:05:12] Sender: msg"
// (same shapes as pipeline/wrapped/whatsapp/chat_parser.py).
const WHATSAPP_LINE_RE =
  /^(?:\[)?\d{1,2}[./]\d{1,2}[./]\d{2,4},?\s+\d{1,2}:\d{2}(?::\d{2})?(?:\s*[AaPp][Mm])?(?:\]|\s+-\s+)/m;

/** Normalize a zip entry name; returns null for traversal/absolute escapes. */
export function normalizeEntryPath(raw: string): string | null {
  const parts = raw.replace(/\\/g, "/").split("/");
  const out: string[] = [];
  for (const part of parts) {
    if (part === "" || part === ".") continue;
    if (part === "..") return null;
    out.push(part);
  }
  return out.length ? out.join("/") : null;
}

function segmentsOf(path: string): string[] {
  return path.split("/").filter(Boolean);
}

export function isTextEntry(entryPath: string): boolean {
  const lower = entryPath.toLowerCase();
  const dot = lower.lastIndexOf(".");
  return dot >= 0 && TEXT_EXTENSIONS.has(lower.slice(dot));
}

/**
 * Detect the platform of a zip from its entry names (content, not the
 * outer file name). Order matters: specific markers win over the generic
 * WhatsApp "one chat .txt" shape.
 */
export function classifyZipEntries(rawEntries: string[]): Platform | null {
  const entries = rawEntries
    .map((e) => normalizeEntryPath(e))
    .filter((e): e is string => e !== null && !e.endsWith("/"));
  if (!entries.length) return null;
  const segmentLists = entries.map(segmentsOf);

  // Google Takeout: a Takeout/ segment (or a standalone Google Photos tree).
  if (segmentLists.some((s) => s.includes("Takeout"))) return "google";
  if (segmentLists.some((s) => s.some((seg) => PHOTOS_SEGMENTS.has(seg)))) return "google";

  // Instagram: your_instagram_activity/ is the builder's anchor directory.
  if (segmentLists.some((s) => s.includes("your_instagram_activity"))) return "instagram";

  // GitHub export repack: repositories metadata and/or bare repos.
  if (entries.some((e) => keptGithubPath(e) !== null)) return "github";

  const hasPlatformDir = segmentLists.some((s) =>
    s.some((seg) => seg === "Takeout" || seg === "your_instagram_activity" || seg === "repositories"),
  );
  const txtCount = entries.filter((e) => e.toLowerCase().endsWith(".txt")).length;
  // Flat WhatsApp shape: a chat .txt at the zip root, plus media — no platform dirs.
  const hasRootTxt = segmentLists.some((s) => s.length === 1 && s[0].toLowerCase().endsWith(".txt"));
  const whatsappShape = !hasPlatformDir && hasRootTxt;
  // Reddit GDPR exports carry the known csvs at the zip root (or under one
  // top-level wrapper folder) — that is also the shape the Python builder
  // reads (data/reddit/export/*.csv; see doctor.py). A chat zip can contain
  // a shared comments.csv at any depth, so a lone known csv must not claim
  // a WhatsApp-shaped archive: the root chat .txt wins unless several known
  // csvs shallowly rule the archive in as a Reddit export.
  const shallowRedditCsvs = new Set(
    segmentLists
      .filter((s) => s.length <= 2)
      .map((s) => s[s.length - 1]?.toLowerCase())
      .filter((b) => b !== undefined && REDDIT_CSVS.has(b)),
  );
  if (whatsappShape && shallowRedditCsvs.size < 3) return "whatsapp";
  if (shallowRedditCsvs.size > 0) return "reddit";
  if (!hasPlatformDir && txtCount >= 1) return "whatsapp";

  return null;
}

/** True for localized WhatsApp chat export file names (hint only). */
export function isWhatsAppChatFileName(name: string): boolean {
  const n = name.toLowerCase();
  return (
    n.includes("whatsapp") ||
    n.includes("ile whatsapp sohbeti") ||
    n.endsWith("_chat.txt") ||
    n.endsWith("_chat.zip") ||
    n.includes("chat with ") ||
    n.includes("sohbeti")
  );
}

/**
 * Sniff a loose .txt: WhatsApp chat export, Steam purchase history, or
 * neither (null → unrecognized). Steam needs a real transaction block, so a
 * random notes file is no longer taken for Steam.
 */
export function sniffTxtKind(head: string, fileName: string): "whatsapp" | "steam" | null {
  if (WHATSAPP_LINE_RE.test(head)) return "whatsapp";
  if (hasSteamTransaction(head)) return "steam";
  if (isWhatsAppChatFileName(fileName)) return "whatsapp";
  return null;
}

function commonPrefixLength(segmentLists: string[][]): number {
  if (!segmentLists.length) return 0;
  let n = segmentLists[0].length;
  for (const segs of segmentLists.slice(1)) {
    let i = 0;
    while (i < n && i < segs.length && segs[i] === segmentLists[0][i]) i++;
    n = i;
  }
  return n;
}

/** Map a Google Takeout entry to its virtual path, or null to skip it. */
export function mapGoogleEntry(path: string): string | null {
  const segs = segmentsOf(path);
  const takeoutIdx = segs.indexOf("Takeout");
  let rest: string[] | null = null;
  if (takeoutIdx >= 0) rest = segs.slice(takeoutIdx + 1);
  else {
    const photosIdx = segs.findIndex((s) => PHOTOS_SEGMENTS.has(s));
    if (photosIdx >= 0) rest = ["Google Photos", ...segs.slice(photosIdx + 1)];
  }
  if (!rest || !rest.length) return null;
  if (PHOTOS_SEGMENTS.has(rest[0])) {
    const rel = rest.slice(1).join("/");
    return rel ? `${VIRTUAL_DIRS.googlePhotos}/${rel}` : null;
  }
  return `${VIRTUAL_DIRS.googleExport}/Takeout/${rest.join("/")}`;
}

/** Map an Instagram entry; `strip` = segments before your_instagram_activity/. */
export function mapInstagramEntry(path: string, strip: number): string {
  const rel = segmentsOf(path).slice(strip).join("/");
  return `${VIRTUAL_DIRS.instagramExport}/${rel}`;
}

function instagramStrip(entries: string[]): number {
  for (const e of entries) {
    const idx = segmentsOf(e).indexOf("your_instagram_activity");
    if (idx >= 0) return idx;
  }
  return commonPrefixLength(entries.map(segmentsOf));
}

/** Map a Reddit entry; known csvs land at the export root the builder reads. */
export function mapRedditEntry(path: string, allEntries: string[]): string {
  const segs = segmentsOf(path);
  const base = segs[segs.length - 1]?.toLowerCase() ?? "";
  if (REDDIT_CSVS.has(base)) return `${VIRTUAL_DIRS.redditExport}/${segs[segs.length - 1]}`;
  const strip = commonPrefixLength(allEntries.map(segmentsOf));
  return `${VIRTUAL_DIRS.redditExport}/${segs.slice(strip).join("/") || segs.join("/")}`;
}

function baseName(name: string): string {
  return name.replace(/\\/g, "/").split("/").filter(Boolean).pop() ?? name;
}

function sanitizeFileName(name: string): string {
  const clean = [...baseName(name)]
    .filter((ch) => {
      const code = ch.codePointAt(0) ?? 0;
      return code > 31 && code !== 127;
    })
    .join("")
    .trim();
  return clean || "file";
}

function uniquify(destName: string, used: Set<string>): string {
  if (!used.has(destName)) {
    used.add(destName);
    return destName;
  }
  const dot = destName.lastIndexOf(".");
  const stem = dot > 0 ? destName.slice(0, dot) : destName;
  const ext = dot > 0 ? destName.slice(dot) : "";
  for (let i = 2; ; i++) {
    const candidate = `${stem} (${i})${ext}`;
    if (!used.has(candidate)) {
      used.add(candidate);
      return candidate;
    }
  }
}

/**
 * Wrap a mount source so WORKERFS exposes it under `destName` (uniquified
 * against `usedNames`), not under the source File's own name. Wrapping a
 * File in another File is lazy — the bytes are read on demand by Python's
 * zipfile, never copied into Wasm memory.
 */
export function wrapMountFile(source: File, destName: string, usedNames: Set<string>): File {
  const name = uniquify(destName, usedNames);
  return new File([source], name, { type: source.type || "application/zip", lastModified: source.lastModified });
}

/**
 * Stable identity for one planned chat upload, used by the worker to tell a
 * re-sent cumulative batch (same source file re-planned) from a new,
 * different upload that happens to share a file name. Keyed on the SOURCE
 * file (name + size + mtime), not the uniquified destName: a duplicate copy
 * re-planned into "chat (2).zip" must identity-match the first mount and be
 * skipped, never mounted (and counted) twice.
 */
export function mountIdentityKey(op: Extract<LayoutOp, { kind: "mount" }>): string {
  return `${op.source.name}\u0000${op.source.size}\u0000${op.source.lastModified}`;
}

async function readZipEntries(file: File): Promise<Entry[] | null> {
  try {
    const reader = new ZipReader(new BlobReader(file));
    // "tolerant": let layout apply its own per-entry traversal rule instead
    // of zip.js rejecting the whole archive for one "../" entry.
    const entries = await reader.getEntries({ filenameValidation: "tolerant" });
    await reader.close();
    return entries;
  } catch {
    return null;
  }
}

/**
 * Plan the virtual layout for a batch of user files. Never throws for one
 * bad file: unrecognized files land in `unrecognized`, encrypted archives
 * in `rejected`, and the rest of the batch still plans.
 */
export async function planFiles(files: File[]): Promise<LayoutPlan> {
  const ops: LayoutOp[] = [];
  const unrecognized: string[] = [];
  const rejected: RejectedFile[] = [];
  const platforms: Record<Platform, boolean> = {
    whatsapp: false,
    instagram: false,
    reddit: false,
    google: false,
    steam: false,
    github: false,
  };
  const usedMountNames = new Set<string>();
  const usedSteamNames = new Set<string>();
  // Only one GitHub archive is used at a time: the last one in the batch
  // wins, earlier ones are reported as dropped (visible replacement note).
  const githubDropped: string[] = [];
  let pendingGithubOp: Extract<LayoutOp, { kind: "githubArchive" }> | null = null;
  const stageGithub = (op: Extract<LayoutOp, { kind: "githubArchive" }>) => {
    if (pendingGithubOp) githubDropped.push(pendingGithubOp.source.name);
    pendingGithubOp = op;
    platforms.github = true;
  };

  for (const file of files) {
    const fileName = sanitizeFileName(file.name);
    const lower = fileName.toLowerCase();

    if (lower.endsWith(".txt")) {
      const head = await file.slice(0, 32768).text();
      const kind = sniffTxtKind(head, fileName);
      if (kind === null) {
        unrecognized.push(fileName);
        continue;
      }
      if (kind === "whatsapp") {
        const zipName = uniquify(fileName.replace(/\.txt$/i, ".zip"), usedMountNames);
        platforms.whatsapp = true;
        ops.push({
          kind: "mount",
          platform: "whatsapp",
          source: file,
          mountDir: VIRTUAL_DIRS.whatsappChats,
          destName: zipName,
          synthFromTxt: true,
          txtEntryName: fileName,
        });
      } else {
        const destName = uniquify(fileName, usedSteamNames);
        platforms.steam = true;
        ops.push({ kind: "copyFile", platform: "steam", source: file, destPath: `${VIRTUAL_DIRS.steam}/${destName}` });
      }
      continue;
    }

    if (isGithubTarName(lower)) {
      stageGithub({ kind: "githubArchive", platform: "github", source: file, format: "tar" });
      continue;
    }

    if (!lower.endsWith(".zip")) {
      // Misnamed download: sniff the content for a GitHub tar before
      // giving up (bounded read; see tar.ts sniffGithubTar).
      if (await sniffGithubTar(file)) {
        stageGithub({ kind: "githubArchive", platform: "github", source: file, format: "tar" });
      } else {
        unrecognized.push(fileName);
      }
      continue;
    }

    const entries = await readZipEntries(file);
    if (!entries || !entries.length) {
      unrecognized.push(fileName);
      continue;
    }
    if (entries.some((e) => e.encrypted)) {
      rejected.push({ name: fileName, reason: "encrypted-zip" });
      continue;
    }

    const fileEntries = entries.filter((e) => !e.directory);
    const normalized = fileEntries.map((e) => normalizeEntryPath(e.filename));
    const names = normalized.filter((n): n is string => n !== null);
    const platform = classifyZipEntries(names);
    if (!platform) {
      unrecognized.push(fileName);
      continue;
    }
    platforms[platform] = true;

    if (platform === "whatsapp") {
      ops.push({
        kind: "mount",
        platform,
        source: file,
        mountDir: VIRTUAL_DIRS.whatsappChats,
        destName: uniquify(fileName, usedMountNames),
        synthFromTxt: false,
      });
      continue;
    }

    if (platform === "github") {
      // Zip repack of the same export tree: the worker streams kept
      // entries out as Blobs (pack files must not land in MEMFS/Wasm).
      stageGithub({ kind: "githubArchive", platform: "github", source: file, format: "zip" });
      continue;
    }

    const igStrip = platform === "instagram" ? instagramStrip(names) : 0;
    fileEntries.forEach((entry, i) => {
      const path = normalized[i];
      if (!path) return; // traversal entries are ignored
      let destPath: string | null = null;
      if (platform === "google") destPath = mapGoogleEntry(path);
      else if (platform === "instagram") destPath = mapInstagramEntry(path, igStrip);
      else if (platform === "reddit") destPath = mapRedditEntry(path, names);
      if (!destPath) return;
      ops.push({
        kind: isTextEntry(path) ? "extract" : "placeholder",
        platform,
        source: file,
        entryName: entry.filename,
        destPath,
      });
    });
  }

  if (pendingGithubOp) ops.push(pendingGithubOp);
  return { ops, unrecognized, rejected, platforms, githubDropped };
}
