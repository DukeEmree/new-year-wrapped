import { describe, expect, test } from "bun:test";
import { gzipSync } from "node:zlib";

import {
  TarParser,
  collectGithubBlobsFromFile,
  collectGithubBlobsFromTar,
  isGithubTarName,
  keptGithubPath,
  mergeRepositoriesJson,
  sniffGithubTar,
  type TarEvent,
} from "./tar";

const enc = new TextEncoder();

type EntrySpec = { name: string; data?: string | Uint8Array; typeflag?: string; prefix?: string };

/** Minimal ustar writer for tests (header fields the parser reads). */
function headerBlock(name: string, size: number, typeflag: string, prefix = ""): Uint8Array {
  const block = new Uint8Array(512);
  const write = (at: number, text: string, len: number) => {
    const bytes = enc.encode(text).subarray(0, len);
    block.set(bytes, at);
  };
  write(0, name, 100);
  write(124, size.toString(8).padStart(11, "0"), 11);
  block[156] = typeflag.charCodeAt(0);
  write(257, "ustar", 5);
  write(263, "00", 2);
  if (prefix) write(345, prefix, 155);
  // checksum: sum with the checksum field treated as spaces
  block.fill(0x20, 148, 156);
  let sum = 0;
  for (const byte of block) sum += byte;
  write(148, sum.toString(8).padStart(6, "0"), 6);
  return block;
}

function makeTar(entries: EntrySpec[]): Uint8Array {
  const parts: Uint8Array[] = [];
  for (const entry of entries) {
    const data = typeof entry.data === "string" ? enc.encode(entry.data) : (entry.data ?? new Uint8Array(0));
    parts.push(headerBlock(entry.name, data.byteLength, entry.typeflag ?? "0", entry.prefix ?? ""));
    parts.push(data);
    const pad = (512 - (data.byteLength % 512)) % 512;
    if (pad) parts.push(new Uint8Array(pad));
  }
  parts.push(new Uint8Array(1024));
  const total = parts.reduce((sum, p) => sum + p.byteLength, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.byteLength;
  }
  return out;
}

function paxRecord(key: string, value: string): string {
  const body = ` ${key}=${value}\n`;
  // Length includes its own decimal digits; iterate to a fixed point.
  let len = body.length + 1;
  while (String(len).length + body.length !== len) len = String(len).length + body.length;
  return `${len}${body}`;
}

async function* chunked(bytes: Uint8Array, size: number): AsyncGenerator<Uint8Array> {
  for (let i = 0; i < bytes.length; i += size) yield bytes.subarray(i, i + size);
}

async function collect(bytes: Uint8Array, chunkSize = 4096) {
  return collectGithubBlobsFromTar(chunked(bytes, chunkSize));
}

function parseAll(bytes: Uint8Array, chunkSize: number): TarEvent[] {
  const parser = new TarParser();
  const events: TarEvent[] = [];
  for (let i = 0; i < bytes.length; i += chunkSize) events.push(...parser.push(bytes.subarray(i, i + chunkSize)));
  events.push(...parser.finish());
  return events;
}

const META = JSON.stringify([{ url: "https://github.com/o/r", private: false, created_at: "2026-01-01T00:00:00Z" }]);

describe("keptGithubPath filter", () => {
  test("keeps metadata, HEAD, packed-refs, refs, pack idx/pack and loose objects", () => {
    expect(keptGithubPath("repositories_000001.json")).toBe("repositories_000001.json");
    expect(keptGithubPath("repositories_000002.json")).toBe("repositories_000002.json");
    expect(keptGithubPath("./repositories/me/rich.git/HEAD")).toBe("repositories/me/rich.git/HEAD");
    expect(keptGithubPath("repositories/me/rich.git/packed-refs")).toBe("repositories/me/rich.git/packed-refs");
    expect(keptGithubPath("repositories/me/rich.git/refs/heads/main")).toBe("repositories/me/rich.git/refs/heads/main");
    expect(keptGithubPath("repositories/me/rich.git/objects/pack/pack-abc.idx")).toBe(
      "repositories/me/rich.git/objects/pack/pack-abc.idx",
    );
    expect(keptGithubPath("repositories/me/rich.git/objects/pack/pack-abc.pack")).toBe(
      "repositories/me/rich.git/objects/pack/pack-abc.pack",
    );
    expect(keptGithubPath(`repositories/me/rich.git/objects/ab/${"c".repeat(38)}`)).toBe(
      `repositories/me/rich.git/objects/ab/${"c".repeat(38)}`,
    );
  });

  test("strips a wrapper folder prefix", () => {
    expect(keptGithubPath("wrapper/repositories_000001.json")).toBe("repositories_000001.json");
    expect(keptGithubPath("wrapper/repositories/me/rich.git/HEAD")).toBe("repositories/me/rich.git/HEAD");
  });

  test("discards everything else", () => {
    for (const path of [
      "profile.json",
      "notes.txt",
      "repositories/me/rich.git/config",
      "repositories/me/rich.git/hooks/pre-commit.sample",
      "repositories/me/rich.git/objects/pack/pack-abc.rev",
      "repositories/me/rich.git/objects/pack/pack-abc.bitmap",
      "repositories/me/rich.git/objects/info/packs",
      "repositories/me/rich.git/objects/ab/short",
      "repositories/me/rich.git/objects/zz/" + "c".repeat(38),
      "repositories/me/rich.git/objects/ab/" + "c".repeat(37),
      "other/repositories_000001.json/extra",
      "../repositories_000001.json",
      "repositories_000001.json/evil",
    ]) {
      expect(keptGithubPath(path), path).toBeNull();
    }
  });

  test("tar name detection", () => {
    expect(isGithubTarName("export.tar.gz")).toBe(true);
    expect(isGithubTarName("export.tgz")).toBe(true);
    expect(isGithubTarName("export.TAR")).toBe(true);
    expect(isGithubTarName("export.zip")).toBe(false);
    expect(isGithubTarName("export.tar.zip")).toBe(false);
  });
});

describe("TarParser", () => {
  test("ustar entry with ustar prefix", () => {
    const bytes = makeTar([{ name: "rich.git/HEAD", data: "ref: refs/heads/main\n", prefix: "repositories/me" }]);
    const events = parseAll(bytes, 4096);
    expect(events[0]).toEqual({ type: "entry", name: "repositories/me/rich.git/HEAD", size: 21, typeflag: "0" });
    const data = events.filter((e) => e.type === "data").map((e) => (e as { chunk: Uint8Array }).chunk);
    expect(new TextDecoder().decode(concatBytes(data))).toBe("ref: refs/heads/main\n");
    expect(events.at(-1)).toEqual({ type: "end", name: "repositories/me/rich.git/HEAD" });
  });

  test("chunk boundaries split across headers, names and data", () => {
    const bytes = makeTar([
      { name: "repositories_000001.json", data: META },
      { name: "junk.txt", data: "discard me" },
      { name: "repositories/me/rich.git/HEAD", data: "x".repeat(1000) },
    ]);
    for (const size of [1, 7, 63, 511, 512, 513, 1024]) {
      const events = parseAll(bytes, size);
      const locked = events.map((e) =>
        e.type === "data" ? `${e.type}:${e.name}:${new TextDecoder().decode(e.chunk)}` : `${e.type}:${e.name}`,
      );
      // Data may arrive in several events; check the joined stream instead.
      const joined: Record<string, string> = {};
      for (const e of events) {
        if (e.type === "data") joined[e.name] = (joined[e.name] ?? "") + new TextDecoder().decode(e.chunk);
      }
      expect(joined, `chunk ${size}`).toEqual({
        "repositories_000001.json": META,
        "junk.txt": "discard me",
        "repositories/me/rich.git/HEAD": "x".repeat(1000),
      });
      expect(events.filter((e) => e.type === "entry").map((e) => (e as { name: string }).name)).toHaveLength(3);
      expect(locked.length).toBeGreaterThan(0);
    }
  });

  test("padding: sizes 0, 1, 511, 512 and 513 round-trip exactly", () => {
    const sizes = [0, 1, 511, 512, 513];
    const bytes = makeTar(
      sizes.map((n, i) => ({ name: `f${i}.bin`, data: new Uint8Array(n).fill(65 + i) })),
    );
    const events = parseAll(bytes, 100);
    const joined: Record<string, Uint8Array> = {};
    for (const e of events) if (e.type === "data") joined[e.name] = concatBytes([joined[e.name] ?? new Uint8Array(0), e.chunk]);
    for (const [i, n] of sizes.entries()) {
      const content = joined[`f${i}.bin`] ?? new Uint8Array(0);
      expect(content.byteLength).toBe(n);
      expect([...content.slice(0, 3)]).toEqual(n === 0 ? [] : [65 + i, 65 + i, 65 + i].slice(0, Math.min(3, n)));
      if (n > 3) expect(new Set(content).size).toBe(1);
    }
    // The entry after a padded block is found at the right offset.
    expect(events.filter((e) => e.type === "entry").map((e) => (e as { name: string }).name)).toEqual(sizes.map((_, i) => `f${i}.bin`));
  });

  test("GNU long name (L) applies to the next entry only", () => {
    const longName = `repositories/${"o".repeat(60)}/${"r".repeat(60)}.git/HEAD`;
    const bytes = makeTar([
      { name: "./@LongLink", data: enc.encode(longName + "\0"), typeflag: "L" },
      { name: "truncated.git/HE", data: "ref: x\n" },
      { name: "repositories_000001.json", data: "[]" },
    ]);
    const events = parseAll(bytes, 333);
    expect(events.filter((e) => e.type === "entry").map((e) => (e as { name: string }).name)).toEqual([
      longName,
      "repositories_000001.json",
    ]);
  });

  test("pax path= header overrides the truncated ustar name", () => {
    const realName = `repositories/${"o".repeat(70)}/${"r".repeat(70)}.git/packed-refs`;
    const bytes = makeTar([
      { name: "paxheader", data: paxRecord("path", realName) + paxRecord("mtime", "1700000000"), typeflag: "x" },
      { name: realName.slice(0, 100), data: "packed\n" },
    ]);
    const events = parseAll(bytes, 128);
    expect(events.filter((e) => e.type === "entry").map((e) => (e as { name: string }).name)).toEqual([realName]);
  });

  test("truncated archives throw on finish", () => {
    const bytes = makeTar([{ name: "a.txt", data: "hello" }]);
    const cut = bytes.subarray(0, 512 + 3);
    expect(() => parseAll(cut, 4096)).toThrow(/Truncated/);
    const halfHeader = bytes.subarray(0, 200);
    expect(() => parseAll(halfHeader, 4096)).toThrow(/Truncated/);
  });
});

function concatBytes(parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((sum, p) => sum + p.byteLength, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.byteLength;
  }
  return out;
}

describe("collectGithubBlobsFromTar", () => {
  test("keeps only what the builder needs; discards the rest mid-stream", async () => {
    const bytes = makeTar([
      { name: "notes.txt", data: "junk" },
      { name: "repositories_000001.json", data: META },
      { name: "repositories/me/rich.git/HEAD", data: "ref: refs/heads/main\n" },
      { name: "repositories/me/rich.git/config", data: "junk-config" },
      { name: "repositories/me/rich.git/refs/heads/main", data: "a".repeat(40) },
      { name: "repositories/me/rich.git/objects/pack/pack-x.pack", data: new Uint8Array([1, 2, 3, 4]) },
      { name: "repositories/me/rich.git/objects/pack/pack-x.rev", data: "junk" },
      { name: `repositories/me/rich.git/objects/ab/${"d".repeat(38)}`, data: "loose" },
    ]);
    const blobs = await collect(bytes, 97);
    expect(blobs.map((b) => b.name)).toEqual([
      "repositories_000001.json",
      "repositories/me/rich.git/HEAD",
      "repositories/me/rich.git/refs/heads/main",
      "repositories/me/rich.git/objects/pack/pack-x.pack",
      `repositories/me/rich.git/objects/ab/${"d".repeat(38)}`,
    ]);
    expect(await blobs[1].data.text()).toBe("ref: refs/heads/main\n");
    expect(new Uint8Array(await blobs[3].data.arrayBuffer())).toEqual(new Uint8Array([1, 2, 3, 4]));
  });

  test("directory and non-regular entries are skipped even inside kept trees", async () => {
    const bytes = makeTar([
      { name: "repositories/me/rich.git/", data: "", typeflag: "5" },
      { name: "repositories/me/rich.git/HEAD", data: "", typeflag: "2" },
      { name: "repositories/me/rich.git/HEAD", data: "ref: refs/heads/main\n" },
    ]);
    const blobs = await collect(bytes);
    expect(blobs.map((b) => b.name)).toEqual(["repositories/me/rich.git/HEAD"]);
  });

  test("split metadata json files merge into one repositories_000001.json", async () => {
    const bytes = makeTar([
      { name: "repositories_000001.json", data: JSON.stringify([{ url: "https://github.com/o/a" }]) },
      { name: "repositories_000002.json", data: JSON.stringify([{ url: "https://github.com/o/b" }]) },
    ]);
    const blobs = await collect(bytes, 41);
    expect(blobs).toHaveLength(1);
    expect(blobs[0].name).toBe("repositories_000001.json");
    expect(JSON.parse(await blobs[0].data.text())).toEqual([
      { url: "https://github.com/o/a" },
      { url: "https://github.com/o/b" },
    ]);
  });

  test("mergeRepositoriesJson tolerates a bare object and rejects scalars", () => {
    expect(JSON.parse(mergeRepositoriesJson(['{"a":1}', '[{"b":2}]']))).toEqual([{ a: 1 }, { b: 2 }]);
    expect(mergeRepositoriesJson(["", "[]"])).toBe("[]");
    expect(() => mergeRepositoriesJson(['"nope"'])).toThrow();
  });

  test("gzip file end-to-end (collectGithubBlobsFromFile) with progress", async () => {
    if (typeof DecompressionStream === "undefined") return;
    const tar = makeTar([
      { name: "repositories_000001.json", data: META },
      { name: "repositories/me/rich.git/HEAD", data: "ref: refs/heads/main\n" },
    ]);
    const file = new File([gzipSync(tar)], "export.tar.gz");
    const seen: number[] = [];
    const blobs = await collectGithubBlobsFromFile(file, { onProgress: (f) => seen.push(f) });
    expect(blobs.map((b) => b.name)).toEqual(["repositories_000001.json", "repositories/me/rich.git/HEAD"]);
    expect(seen.length).toBeGreaterThan(0);
    expect(seen.at(-1)).toBe(1);
    expect(seen.every((f) => f >= 0 && f <= 1)).toBe(true);
  });

  test("plain (uncompressed) tar file works through the same path", async () => {
    const tar = makeTar([{ name: "repositories_000001.json", data: META }]);
    const file = new File([tar], "export.tar");
    const blobs = await collectGithubBlobsFromFile(file);
    expect(blobs.map((b) => b.name)).toEqual(["repositories_000001.json"]);
  });
});

describe("sniffGithubTar (content detection for misnamed archives)", () => {
  test("gzipped tar with a GitHub marker entry sniffs true under any name", async () => {
    if (typeof DecompressionStream === "undefined") return;
    const tar = makeTar([
      { name: "repositories_000001.json", data: META },
      { name: "x.bin", data: "z".repeat(100) },
    ]);
    expect(await sniffGithubTar(new File([gzipSync(tar)], "download.bin"))).toBe(true);
  });

  test("plain tar with marker sniffs true; unrelated files false", async () => {
    const tar = makeTar([{ name: "repositories/me/rich.git/HEAD", data: "ref: x\n" }]);
    expect(await sniffGithubTar(new File([tar], "archive.dat"))).toBe(true);
    expect(await sniffGithubTar(new File(["%PDF-1.7 not a tar"], "doc.pdf"))).toBe(false);
    expect(await sniffGithubTar(new File(["hello"], "notes.txt"))).toBe(false);
  });
});
