// Streaming GitHub "Export account data" (.tar.gz) reader for the browser
// engine. Archives can be hundreds of MB to several GB, so nothing here ever
// buffers the whole archive: headers are parsed incrementally from a small
// sliding buffer (512-byte blocks, ustar + GNU long names + pax `path=`
// headers, 512-byte padding), entry data is passed through chunk by chunk,
// and only the entries the GitHub builder needs are accumulated — each kept
// entry as a Blob, which the worker then mounts read-only via WORKERFS so
// pack files never enter Wasm memory.
//
// Kept entries (canonicalized by stripping any wrapper-folder prefix):
//   repositories_00000N.json                       (metadata, merged to one)
//   repositories/<owner>/<repo>.git/HEAD, packed-refs, refs/**,
//   objects/pack/*.idx|*.pack, objects/<2 hex>/<38 hex>   (loose objects)

const BLOCK = 512;
const META_RE = /^repositories_\d+\.json$/;
const LOOSE_DIR_RE = /^[0-9a-f]{2}$/i;
const LOOSE_OBJ_RE = /^[0-9a-f]{38}$/i;

export type GithubBlob = { name: string; data: Blob };
export type TarEntryEvent = { type: "entry"; name: string; size: number; typeflag: string };
export type TarDataEvent = { type: "data"; name: string; chunk: Uint8Array<ArrayBuffer> };
export type TarEndEvent = { type: "end"; name: string };
export type TarEvent = TarEntryEvent | TarDataEvent | TarEndEvent;

/** True for `.tar.gz` / `.tgz` / `.tar` file names. */
export function isGithubTarName(name: string): boolean {
  return /\.(tar\.gz|tgz|tar)$/i.test(name);
}

/**
 * Canonical kept path for a raw archive entry, or null when the entry must
 * be discarded. A wrapper folder in front of `repositories_00000N.json` or
 * `repositories/<owner>/<repo>.git/` is stripped.
 */
export function keptGithubPath(raw: string): string | null {
  const parts = raw
    .replace(/\\/g, "/")
    .split("/")
    .filter((seg) => seg !== "" && seg !== ".");
  if (parts.includes("..")) return null;

  const metaIdx = parts.findIndex((seg) => META_RE.test(seg));
  const repoIdx = parts.findIndex(
    (seg, i) => seg === "repositories" && i + 2 < parts.length && parts[i + 2].endsWith(".git"),
  );
  let anchor = -1;
  if (metaIdx >= 0 && (repoIdx < 0 || metaIdx < repoIdx)) anchor = metaIdx;
  else if (repoIdx >= 0) anchor = repoIdx;
  if (anchor < 0) return null;

  const canonical = parts.slice(anchor);
  if (canonical.length === 1) return META_RE.test(canonical[0]) ? canonical[0] : null;
  if (canonical[0] !== "repositories" || canonical.length < 4) return null;
  const [, owner, repoDir, ...rest] = canonical;
  if (!owner || repoDir.length <= ".git".length) return null;
  if (rest.length === 1 && (rest[0] === "HEAD" || rest[0] === "packed-refs")) return canonical.join("/");
  if (rest[0] === "refs" && rest.length >= 2) return canonical.join("/");
  if (rest[0] === "objects" && rest[1] === "pack" && rest.length === 3 && /\.(idx|pack)$/.test(rest[2])) {
    return canonical.join("/");
  }
  if (
    rest[0] === "objects" &&
    rest.length === 3 &&
    LOOSE_DIR_RE.test(rest[1] ?? "") &&
    LOOSE_OBJ_RE.test(rest[2] ?? "")
  ) {
    return canonical.join("/");
  }
  return null;
}

/** Merge split `repositories_00000N.json` metadata arrays into one JSON array string. */
export function mergeRepositoriesJson(texts: string[]): string {
  const out: unknown[] = [];
  for (const text of texts) {
    const trimmed = text.trim();
    if (!trimmed) continue;
    const parsed: unknown = JSON.parse(trimmed);
    if (Array.isArray(parsed)) out.push(...parsed);
    else if (parsed && typeof parsed === "object") out.push(parsed);
    else throw new Error("GitHub repositories metadata is not a JSON array");
  }
  return JSON.stringify(out);
}

function decodeField(bytes: Uint8Array): string {
  const nul = bytes.indexOf(0);
  return new TextDecoder("utf-8").decode(nul >= 0 ? bytes.subarray(0, nul) : bytes);
}

function parseSizeField(bytes: Uint8Array): number {
  if (bytes[0] & 0x80) {
    // GNU base-256 size encoding.
    let value = bytes[0] & 0x7f;
    for (let i = 1; i < bytes.length; i++) value = value * 256 + bytes[i];
    return value;
  }
  const text = new TextDecoder("ascii").decode(bytes).replace(/\0.*$/, "").trim();
  if (!text) return 0;
  const value = Number.parseInt(text, 8);
  if (!Number.isFinite(value) || value < 0) throw new Error("Malformed tar entry size");
  return value;
}

type Capture = "file" | "meta" | "skip";

/**
 * Incremental tar parser. Feed arbitrary chunks (any split point, even
 * mid-header); `push` returns the events completed by that chunk. GNU long
 * names (`L`) and pax extended headers (`x`, `path=`) are applied to the
 * following entry and never surface as events themselves. Call `finish()`
 * at EOF: a stream cut mid-entry is an error.
 */
export class TarParser {
  private buf: Uint8Array<ArrayBuffer> = new Uint8Array(0);
  private mode: "header" | "data" | "padding" = "header";
  private remaining = 0;
  private padRemaining = 0;
  private entrySize = 0;
  private currentName = "";
  private capture: Capture = "skip";
  private metaParts: Uint8Array[] = [];
  private pendingLongName: string | null = null;
  private pendingPaxPath: string | null = null;
  private zeroBlocks = 0;
  private finished = false;

  push(chunk: Uint8Array<ArrayBuffer>): TarEvent[] {
    if (chunk.byteLength === 0) return [];
    this.buf = this.buf.byteLength === 0 ? chunk.slice() : concat(this.buf, chunk);
    const events: TarEvent[] = [];
    this.drain(events);
    return events;
  }

  finish(): TarEvent[] {
    if (this.mode !== "header") throw new Error("Truncated tar archive (entry data incomplete)");
    if (this.buf.byteLength > 0 && !isAllZero(this.buf)) {
      throw new Error("Truncated tar archive (partial header block)");
    }
    this.buf = new Uint8Array(0);
    return [];
  }

  private drain(events: TarEvent[]): void {
    for (;;) {
      if (this.finished) {
        this.buf = new Uint8Array(0);
        return;
      }
      if (this.mode === "header") {
        if (this.buf.byteLength < BLOCK) return;
        const header = this.buf.subarray(0, BLOCK);
        this.buf = this.buf.subarray(BLOCK);
        if (isAllZero(header)) {
          this.zeroBlocks++;
          if (this.zeroBlocks >= 2) this.finished = true;
          continue;
        }
        this.zeroBlocks = 0;
        this.beginEntry(header, events);
        continue;
      }
      if (this.mode === "data") {
        if (this.remaining > 0) {
          if (this.buf.byteLength === 0) return;
          const take = Math.min(this.remaining, this.buf.byteLength);
          const piece = this.buf.subarray(0, take);
          this.buf = this.buf.subarray(take);
          this.remaining -= take;
          if (this.capture === "meta") this.metaParts.push(piece.slice());
          else if (this.capture === "file") events.push({ type: "data", name: this.currentName, chunk: piece });
          if (this.remaining > 0) continue;
        }
        this.completeEntry(events);
        continue;
      }
      // padding
      if (this.padRemaining === 0) {
        this.mode = "header";
        continue;
      }
      if (this.buf.byteLength === 0) return;
      const take = Math.min(this.padRemaining, this.buf.byteLength);
      this.buf = this.buf.subarray(take);
      this.padRemaining -= take;
      if (this.padRemaining === 0) this.mode = "header";
    }
  }

  private beginEntry(header: Uint8Array, events: TarEvent[]): void {
    const typeflag = String.fromCharCode(header[156]);
    const size = parseSizeField(header.subarray(124, 136));
    this.entrySize = size;
    this.remaining = size;
    this.metaParts = [];

    if (typeflag === "L" || typeflag === "x" || typeflag === "X" || typeflag === "g") {
      this.capture = typeflag === "g" ? "skip" : "meta";
      this.currentName = "";
      this.mode = "data";
      this.metaKind = typeflag;
      return;
    }

    let name = decodeField(header.subarray(0, 100));
    const magic = new TextDecoder("ascii").decode(header.subarray(257, 262));
    if (magic.startsWith("ustar")) {
      const prefix = decodeField(header.subarray(345, 500));
      if (prefix) name = `${prefix}/${name}`;
    }
    const effective = this.pendingPaxPath ?? this.pendingLongName ?? name;
    this.pendingPaxPath = null;
    this.pendingLongName = null;
    this.currentName = effective;
    this.capture = "file";
    this.mode = "data";
    events.push({ type: "entry", name: effective, size, typeflag });
  }

  // Which meta entry kind the running capture belongs to ("L" | "x" | "X" | "g").
  private metaKind: string | null = null;

  private completeEntry(events: TarEvent[]): void {
    const pad = (BLOCK - (this.entrySize % BLOCK)) % BLOCK;
    if (this.capture === "meta") {
      const bytes = concat(...this.metaParts);
      this.metaParts = [];
      if (this.metaKind === "L") {
        const text = new TextDecoder("utf-8").decode(bytes).replace(/\0.*$/, "");
        this.pendingLongName = text;
      } else if (this.metaKind === "x" || this.metaKind === "X") {
        this.parsePax(new TextDecoder("utf-8").decode(bytes));
      }
      this.metaKind = null;
    } else if (this.capture === "file") {
      events.push({ type: "end", name: this.currentName });
    }
    this.capture = "skip";
    this.currentName = "";
    this.padRemaining = pad;
    this.mode = pad === 0 ? "header" : "padding";
  }

  private parsePax(text: string): void {
    let pos = 0;
    while (pos < text.length) {
      const space = text.indexOf(" ", pos);
      if (space < 0) break;
      const len = Number.parseInt(text.slice(pos, space), 10);
      if (!Number.isFinite(len) || len <= 0 || pos + len > text.length + 1) break;
      const record = text.slice(space + 1, pos + len).replace(/\n$/, "");
      const eq = record.indexOf("=");
      if (eq > 0) {
        const key = record.slice(0, eq);
        const value = record.slice(eq + 1);
        if (key === "path") this.pendingPaxPath = value;
      }
      pos += len;
    }
  }
}

function concat(...parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const total = parts.reduce((sum, p) => sum + p.byteLength, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.byteLength;
  }
  return out;
}

function isAllZero(bytes: Uint8Array): boolean {
  for (const byte of bytes) if (byte !== 0) return false;
  return true;
}

async function collectFromParser(
  parser: TarParser,
  feed: (emit: (events: TarEvent[]) => Promise<void>) => Promise<void>,
): Promise<GithubBlob[]> {
  const blobs: GithubBlob[] = [];
  const metaTexts: string[] = [];
  const state: { current: { canonical: string | null; parts: Uint8Array[] | null; isMeta: boolean } | null } = {
    current: null,
  };

  const handle = async (events: TarEvent[]): Promise<void> => {
    for (const event of events) {
      if (event.type === "entry") {
        const regular = event.typeflag === "0" || event.typeflag === "\0" || event.typeflag === "";
        const canonical = regular ? keptGithubPath(event.name) : null;
        state.current = { canonical, parts: canonical ? [] : null, isMeta: canonical ? META_RE.test(canonical) : false };
      } else if (event.type === "data") {
        if (state.current?.parts) state.current.parts.push(event.chunk.slice());
      } else {
        const current = state.current;
        if (current?.parts && current.canonical) {
          const blob = new Blob(current.parts as BlobPart[]);
          if (current.isMeta) metaTexts.push(await blob.text());
          else blobs.push({ name: current.canonical, data: blob });
        }
        state.current = null;
      }
    }
  };

  await feed(async (events) => {
    await handle(events);
  });
  await handle(parser.finish());
  if (state.current?.parts && state.current.canonical) throw new Error("Truncated tar archive (unterminated entry)");

  if (metaTexts.length > 0) {
    const merged = mergeRepositoriesJson(metaTexts);
    blobs.unshift({ name: "repositories_000001.json", data: new Blob([merged], { type: "application/json" }) });
  }
  return blobs;
}

/**
 * Iterate a byte source chunk by chunk. ReadableStream async iteration is
 * not available in every worker (Chrome shipped it late), so streams go
 * through an explicit reader loop; plain async iterables pass through.
 */
async function* chunksOf(source: AsyncIterable<Uint8Array>): AsyncGenerator<Uint8Array> {
  const withReader = source as AsyncIterable<Uint8Array> & {
    getReader?: () => ReadableStreamDefaultReader<Uint8Array>;
  };
  if (typeof withReader.getReader === "function") {
    const reader = withReader.getReader();
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        yield value;
      }
    } finally {
      reader.releaseLock();
    }
    return;
  }
  yield* source;
}

/**
 * Stream a tar byte source and collect only the kept GitHub entries as
 * Blobs (metadata JSON files merged into one `repositories_000001.json`).
 * `onBytes` reports cumulative *decompressed tar* bytes read.
 */
export async function collectGithubBlobsFromTar(
  source: AsyncIterable<Uint8Array>,
  opts: { onBytes?: (decompressedBytes: number) => void } = {},
): Promise<GithubBlob[]> {
  const parser = new TarParser();
  let total = 0;
  return collectFromParser(parser, async (emit) => {
    for await (const chunk of chunksOf(source)) {
      total += chunk.byteLength;
      opts.onBytes?.(total);
      // Stream chunks are ArrayBuffer-backed; the lib stream generics spell it loosely.
      await emit(parser.push(chunk as Uint8Array<ArrayBuffer>));
    }
  });
}

/**
 * The tar byte stream for an uploaded file: gzip-decompressed when the
 * content starts with the gzip magic, raw otherwise. `onRead` reports
 * cumulative *compressed* (on-disk) bytes pulled from the file, for
 * progress (bytes read / file size).
 */
export async function githubTarStream(
  file: Blob,
  onRead?: (compressedBytes: number) => void,
): Promise<ReadableStream<Uint8Array>> {
  let read = 0;
  const counted = (raw: ReadableStream<Uint8Array>): ReadableStream<Uint8Array> => {
    const reader = raw.getReader();
    return new ReadableStream<Uint8Array>({
      pull(controller) {
        return reader.read().then(
          ({ done, value }) => {
            if (done) {
              controller.close();
              return;
            }
            read += value.byteLength;
            onRead?.(read);
            controller.enqueue(value);
          },
          (err) => controller.error(err),
        );
      },
      cancel(reason) {
        return reader.cancel(reason);
      },
    });
  };

  const head = new Uint8Array(await file.slice(0, 512).arrayBuffer());
  const raw = counted(file.stream());
  if (head[0] === 0x1f && head[1] === 0x8b) {
    if (typeof DecompressionStream === "undefined") {
      throw new Error("This browser cannot decompress gzip archives (DecompressionStream missing)");
    }
    // DecompressionStream's lib.dom types predate the generic stream types.
    return raw.pipeThrough(new DecompressionStream("gzip") as unknown as TransformStream<Uint8Array, Uint8Array>);
  }
  return raw;
}

/** Collect the kept GitHub blobs from an uploaded `.tar[.gz]` file, with on-disk read progress. */
export async function collectGithubBlobsFromFile(
  file: Blob,
  opts: { onProgress?: (fraction: number) => void } = {},
): Promise<GithubBlob[]> {
  const total = file.size;
  const stream = await githubTarStream(file, (n) => {
    if (total > 0) opts.onProgress?.(Math.min(1, n / total));
  });
  return collectGithubBlobsFromTar(stream as AsyncIterable<Uint8Array>);
}

/**
 * Content sniff for misnamed archives: true when the file is a tar (plain
 * or gzipped) whose early entries include a kept GitHub path. Bounded:
 * stops after ~16 MB of decompressed bytes or 1000 entries, whichever
 * comes first — correctly-named archives never need this path.
 */
export async function sniffGithubTar(file: Blob): Promise<boolean> {
  const head = new Uint8Array(await file.slice(0, 512).arrayBuffer());
  const gz = head[0] === 0x1f && head[1] === 0x8b;
  const ustar = head.byteLength >= 262 && new TextDecoder("ascii").decode(head.subarray(257, 262)).startsWith("ustar");
  if (!gz && !ustar) return false;

  let stream: ReadableStream<Uint8Array>;
  try {
    stream = await githubTarStream(file);
  } catch {
    return false;
  }
  const reader = stream.getReader();
  const parser = new TarParser();
  let decompressed = 0;
  let entries = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return false;
      decompressed += value.byteLength;
      if (decompressed > 16 * 1024 * 1024) return false;
      for (const event of parser.push(value as Uint8Array<ArrayBuffer>)) {
        if (event.type !== "entry") continue;
        entries++;
        if (keptGithubPath(event.name) !== null) return true;
        if (entries >= 1000) return false;
      }
    }
  } catch {
    return false;
  } finally {
    await reader.cancel().catch(() => undefined);
  }
}
