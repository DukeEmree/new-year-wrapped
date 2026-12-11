import { describe, expect, test } from "bun:test";
import { gzipSync } from "node:zlib";
import { BlobWriter, TextReader, ZipWriter } from "@zip.js/zip.js";

import {
  classifyZipEntries,
  isTextEntry,
  mountIdentityKey,
  normalizeEntryPath,
  planFiles,
  sniffTxtKind,
  wrapMountFile,
  type LayoutOp,
} from "./layout";

const WA_CHAT_EN = "1.03.2026, 09:05 - Alex Morgan: hello there\n1.03.2026, 09:06 - Me Myself: hi!\n";
const WA_CHAT_TR_IOS = "[01.03.2026, 09:05:12] Alex Morgan: merhaba\n[01.03.2026, 09:06:12] Me Myself: selam\n";
const STEAM_TXT = "12 Jan 2026\nSynthetic Game\nPurchase\n$19.99\n";

async function makeZip(
  entries: Record<string, string>,
  opts: { name?: string; zip64?: boolean; password?: string } = {},
): Promise<File> {
  const writer = new ZipWriter(new BlobWriter("application/zip"), {
    zip64: opts.zip64 ?? false,
    password: opts.password,
  });
  for (const [name, content] of Object.entries(entries)) {
    await writer.add(name, new TextReader(content));
  }
  const blob = await writer.close();
  return new File([blob], opts.name ?? "archive.zip", { type: "application/zip" });
}

function kinds(ops: LayoutOp[]) {
  return ops.map((o) => o.kind);
}

function dests(ops: LayoutOp[]) {
  return ops.map((o) => (o.kind === "mount" ? o.destName : o.kind === "githubArchive" ? o.source.name : o.destPath));
}

/** Minimal ustar archive (one or more text entries) for GitHub-tar planning tests. */
function makeTarGz(entries: Record<string, string>): Uint8Array {
  const enc = new TextEncoder();
  const parts: Uint8Array[] = [];
  for (const [name, text] of Object.entries(entries)) {
    const data = enc.encode(text);
    const header = new Uint8Array(512);
    header.set(enc.encode(name).subarray(0, 100), 0);
    header.set(enc.encode(data.byteLength.toString(8).padStart(11, "0")), 124);
    header[156] = "0".charCodeAt(0);
    header.set(enc.encode("ustar"), 257);
    header.fill(0x20, 148, 156);
    let sum = 0;
    for (const byte of header) sum += byte;
    header.set(enc.encode(sum.toString(8).padStart(6, "0")), 148);
    parts.push(header, data);
    const pad = (512 - (data.byteLength % 512)) % 512;
    if (pad) parts.push(new Uint8Array(pad));
  }
  parts.push(new Uint8Array(1024));
  const total = parts.reduce((n, p) => n + p.byteLength, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.byteLength;
  }
  return gzipSync(out);
}

describe("pure helpers", () => {
  test("classifies zip entries by content", () => {
    expect(classifyZipEntries(["Takeout/YouTube and YouTube Music/history/watch-history.json"])).toBe("google");
    expect(classifyZipEntries(["your_instagram_activity/messages/inbox/a/message_1.json"])).toBe("instagram");
    expect(classifyZipEntries(["comments.csv", "posts.csv"])).toBe("reddit");
    expect(classifyZipEntries(["WhatsApp Chat with Alex.txt", "IMG-20260101-WA0001.jpg"])).toBe("whatsapp");
    expect(classifyZipEntries(["_chat.txt"])).toBe("whatsapp");
    expect(classifyZipEntries(["random.bin", "notes.md"])).toBeNull();
    expect(classifyZipEntries(["repositories_000001.json", "repositories/me/rich.git/HEAD"])).toBe("github");
    expect(classifyZipEntries(["wrapper/repositories_000001.json"])).toBe("github");
  });

  test("WhatsApp chat containing a shared comments.csv is not misclassified as Reddit", () => {
    expect(classifyZipEntries(["WhatsApp Chat with Alex.txt", "comments.csv", "IMG-20260101-WA0001.jpg"])).toBe(
      "whatsapp",
    );
    expect(classifyZipEntries(["_chat.txt", "comments.csv"])).toBe("whatsapp");
  });

  test("real Reddit GDPR shape (known csvs at root) still classifies as Reddit", () => {
    expect(
      classifyZipEntries(["comments.csv", "posts.csv", "comment_votes.csv", "post_votes.csv", "chat_history.csv"]),
    ).toBe("reddit");
    // One top-level wrapper folder is still Reddit (existing nested case).
    expect(classifyZipEntries(["export/comments.csv", "export/posts.csv", "export/sub-thing/extra.txt"])).toBe("reddit");
  });

  test("text vs placeholder classification", () => {
    expect(isTextEntry("a/b.json")).toBe(true);
    expect(isTextEntry("a/b.HTML")).toBe(true);
    expect(isTextEntry("a/b.csv")).toBe(true);
    expect(isTextEntry("a/b.txt")).toBe(true);
    expect(isTextEntry("a/photo.jpg")).toBe(false);
    expect(isTextEntry("a/clip.mp4")).toBe(false);
    expect(isTextEntry("no-extension")).toBe(false);
  });

  test("traversal entries normalize to null", () => {
    expect(normalizeEntryPath("../evil.json")).toBeNull();
    expect(normalizeEntryPath("Takeout/../../evil.json")).toBeNull();
    expect(normalizeEntryPath("/Takeout/x.json")).toBe("Takeout/x.json");
    expect(normalizeEntryPath("Takeout\\My Activity\\x.json")).toBe("Takeout/My Activity/x.json");
  });

  test("sniffs loose txt files", () => {
    expect(sniffTxtKind(WA_CHAT_EN, "WhatsApp Chat with Alex.txt")).toBe("whatsapp");
    expect(sniffTxtKind(WA_CHAT_TR_IOS, "_chat.txt")).toBe("whatsapp");
    expect(sniffTxtKind(WA_CHAT_EN, "anything.txt")).toBe("whatsapp");
    expect(sniffTxtKind(STEAM_TXT, "purchases.txt")).toBe("steam");
    expect(sniffTxtKind(STEAM_TXT, "notes.txt")).toBe("steam");
    // Neither a chat nor a real Steam transaction: no longer taken for Steam.
    expect(sniffTxtKind("shopping list\nmilk\neggs\n", "notes.txt")).toBeNull();
    expect(sniffTxtKind("12 Jan 2026\nGame\n", "steam.txt")).toBeNull();
  });

  test("planFiles puts a random .txt in unrecognized, not Steam", async () => {
    const notes = new File(["shopping list\nmilk\n"], "notes.txt", { type: "text/plain" });
    const steam = new File([STEAM_TXT], "purchases.txt", { type: "text/plain" });
    const plan = await planFiles([notes, steam]);
    expect(plan.unrecognized).toEqual(["notes.txt"]);
    expect(plan.platforms.steam).toBe(true);
    expect(plan.ops.filter((o) => o.platform === "steam")).toHaveLength(1);
  });
});

describe("planFiles", () => {
  test("WhatsApp chat zip, English name, mounted as-is", async () => {
    const file = await makeZip(
      { "WhatsApp Chat with Alex Morgan.txt": WA_CHAT_EN, "IMG-20260101-WA0001.jpg": "x" },
      { name: "WhatsApp Chat with Alex Morgan.zip" },
    );
    const plan = await planFiles([file]);
    expect(plan.platforms.whatsapp).toBe(true);
    expect(plan.unrecognized).toEqual([]);
    expect(plan.ops).toHaveLength(1);
    const op = plan.ops[0];
    expect(op.kind).toBe("mount");
    if (op.kind === "mount") {
      expect(op.destName).toBe("WhatsApp Chat with Alex Morgan.zip");
      expect(op.mountDir).toBe("/data/whatsapp/chats");
      expect(op.synthFromTxt).toBe(false);
    }
  });

  test("WhatsApp chat zip, Turkish name and iOS _chat.txt inside", async () => {
    const file = await makeZip({ "_chat.txt": WA_CHAT_TR_IOS }, { name: "Alex Morgan ile WhatsApp Sohbeti.zip" });
    const plan = await planFiles([file]);
    expect(plan.platforms.whatsapp).toBe(true);
    expect(kinds(plan.ops)).toEqual(["mount"]);
  });

  test("loose WhatsApp chat txt is wrapped as a zip mount", async () => {
    const file = new File(["\ufeff" + WA_CHAT_EN], "WhatsApp Chat with Alex.txt", { type: "text/plain" });
    const plan = await planFiles([file]);
    expect(plan.ops).toHaveLength(1);
    const op = plan.ops[0];
    expect(op.kind).toBe("mount");
    if (op.kind === "mount") {
      expect(op.synthFromTxt).toBe(true);
      expect(op.destName).toBe("WhatsApp Chat with Alex.zip");
      expect(op.txtEntryName).toBe("WhatsApp Chat with Alex.txt");
    }
  });

  test("Steam txt goes to /data/steam", async () => {
    const file = new File([STEAM_TXT], "purchases.txt", { type: "text/plain" });
    const plan = await planFiles([file]);
    expect(plan.platforms.steam).toBe(true);
    expect(plan.ops).toEqual([
      expect.objectContaining({ kind: "copyFile", destPath: "/data/steam/purchases.txt" }),
    ]);
  });

  test("Instagram zip maps entries under the export root", async () => {
    const file = await makeZip(
      {
        "your_instagram_activity/messages/inbox/alex_1/message_1.json": "{\"messages\": []}",
        "your_instagram_activity/messages/inbox/alex_1/photo_1.jpg": "jpeg-bytes",
        "media/posts/202601/photo.jpg": "jpeg-bytes",
      },
      { name: "instagram-export.zip" },
    );
    const plan = await planFiles([file]);
    expect(plan.platforms.instagram).toBe(true);
    expect(kinds(plan.ops)).toEqual(["extract", "placeholder", "placeholder"]);
    expect(dests(plan.ops)).toEqual([
      "/data/instagram/export/your_instagram_activity/messages/inbox/alex_1/message_1.json",
      "/data/instagram/export/your_instagram_activity/messages/inbox/alex_1/photo_1.jpg",
      "/data/instagram/export/media/posts/202601/photo.jpg",
    ]);
  });

  test("Instagram zip wrapped in a top folder keeps root alignment", async () => {
    const file = await makeZip(
      {
        "instagram-alex/your_instagram_activity/likes/liked_posts.json": "[]",
        "instagram-alex/media/stories/202601/clip.mp4": "mp4",
      },
      { name: "instagram-part.zip" },
    );
    const plan = await planFiles([file]);
    expect(dests(plan.ops)).toEqual([
      "/data/instagram/export/your_instagram_activity/likes/liked_posts.json",
      "/data/instagram/export/media/stories/202601/clip.mp4",
    ]);
  });

  test("Reddit GDPR csvs land at the export root", async () => {
    const file = await makeZip(
      { "comments.csv": "date,body\n", "posts.csv": "date\n", "chat_history.csv": "created_at,username\n" },
      { name: "reddit-data.zip" },
    );
    const plan = await planFiles([file]);
    expect(plan.platforms.reddit).toBe(true);
    expect(dests(plan.ops)).toEqual([
      "/data/reddit/export/comments.csv",
      "/data/reddit/export/posts.csv",
      "/data/reddit/export/chat_history.csv",
    ]);
  });

  test("Reddit zip nested in one folder is flattened for known csvs", async () => {
    const file = await makeZip({ "export/comments.csv": "date,body\n", "export/sub-thing/extra.txt": "hi" });
    const plan = await planFiles([file]);
    expect(dests(plan.ops)).toContain("/data/reddit/export/comments.csv");
    expect(plan.ops.every((o) => o.kind === "extract" || o.kind === "placeholder")).toBe(true);
  });

  test("Google Takeout maps under export/Takeout and Photos sidecars under photos/", async () => {
    const file = await makeZip(
      {
        "Takeout/YouTube and YouTube Music/history/watch-history.json": "[]",
        "Takeout/My Activity/Search/MyActivity.json": "[]",
        "Takeout/Google Photos/Album A/IMG_1.jpg.json": "{}",
        "Takeout/Google Photos/Album A/IMG_1.jpg": "jpeg",
      },
      { name: "takeout-2026.zip" },
    );
    const plan = await planFiles([file]);
    expect(plan.platforms.google).toBe(true);
    expect(kinds(plan.ops)).toEqual(["extract", "extract", "extract", "placeholder"]);
    expect(dests(plan.ops)).toEqual([
      "/data/google/export/Takeout/YouTube and YouTube Music/history/watch-history.json",
      "/data/google/export/Takeout/My Activity/Search/MyActivity.json",
      "/data/google/photos/Album A/IMG_1.jpg.json",
      "/data/google/photos/Album A/IMG_1.jpg",
    ]);
  });

  test("split Takeout zips merge into the same tree", async () => {
    const part1 = await makeZip({ "Takeout/YouTube and YouTube Music/history/watch-history.json": "[]" }, { name: "takeout-001.zip" });
    const part2 = await makeZip({ "Takeout/My Activity/Search/MyActivity.json": "[]" }, { name: "takeout-002.zip" });
    const plan = await planFiles([part1, part2]);
    expect(plan.platforms.google).toBe(true);
    expect(dests(plan.ops)).toEqual([
      "/data/google/export/Takeout/YouTube and YouTube Music/history/watch-history.json",
      "/data/google/export/Takeout/My Activity/Search/MyActivity.json",
    ]);
  });

  test("unknown zip and unsupported file type are unrecognized", async () => {
    const zip = await makeZip({ "random.bin": "x", "notes.md": "hi" }, { name: "mystery.zip" });
    const pdf = new File(["%PDF"], "doc.pdf");
    const plan = await planFiles([zip, pdf]);
    expect(plan.unrecognized).toEqual(["mystery.zip", "doc.pdf"]);
    expect(plan.ops).toEqual([]);
  });

  test("corrupt zip is unrecognized, not a crash", async () => {
    const file = new File(["not a zip at all"], "broken.zip");
    const plan = await planFiles([file]);
    expect(plan.unrecognized).toEqual(["broken.zip"]);
  });

  test("traversal entries are ignored", async () => {
    const file = await makeZip({
      "Takeout/YouTube and YouTube Music/history/watch-history.json": "[]",
      "../evil.json": "{}",
    });
    const plan = await planFiles([file]);
    expect(plan.ops).toHaveLength(1);
    expect(dests(plan.ops)[0]).not.toContain("..");
  });

  test("encrypted zip is rejected per-file and the rest of the batch still plans", async () => {
    const encrypted = await makeZip({ "Takeout/x.json": "{}" }, { name: "locked.zip", password: "secret" });
    const good = await makeZip({ "WhatsApp Chat with Alex.txt": WA_CHAT_EN }, { name: "chat.zip" });
    const plan = await planFiles([encrypted, good]);
    expect(plan.rejected).toEqual([{ name: "locked.zip", reason: "encrypted-zip" }]);
    expect(plan.platforms.whatsapp).toBe(true);
    expect(plan.ops).toHaveLength(1);
    expect(plan.ops[0].kind).toBe("mount");
  });

  test("zip64 archives are read via the central directory", async () => {
    const file = await makeZip({ "WhatsApp Chat with Alex.txt": WA_CHAT_EN }, { name: "big.zip", zip64: true });
    const plan = await planFiles([file]);
    expect(plan.platforms.whatsapp).toBe(true);
    expect(kinds(plan.ops)).toEqual(["mount"]);
  });

  test("GitHub .tar.gz by name plans a githubArchive tar op", async () => {
    const file = new File([makeTarGz({ "repositories_000001.json": "[]" })], "github-export.tar.gz");
    const plan = await planFiles([file]);
    expect(plan.platforms.github).toBe(true);
    expect(plan.githubDropped).toEqual([]);
    expect(plan.unrecognized).toEqual([]);
    expect(kinds(plan.ops)).toEqual(["githubArchive"]);
    const op = plan.ops[0];
    if (op.kind === "githubArchive") expect(op.format).toBe("tar");
  });

  test("a second GitHub archive in one batch replaces the first (dropped reported)", async () => {
    const first = new File([makeTarGz({ "repositories_000001.json": "[]" })], "first.tar.gz");
    const second = new File([makeTarGz({ "repositories_000001.json": "[]" })], "second.tgz");
    const plan = await planFiles([first, second]);
    expect(plan.platforms.github).toBe(true);
    expect(plan.githubDropped).toEqual(["first.tar.gz"]);
    expect(plan.ops).toHaveLength(1);
    const op = plan.ops[0];
    expect(op.kind).toBe("githubArchive");
    if (op.kind === "githubArchive") expect(op.source.name).toBe("second.tgz");
  });

  test("GitHub zip repack plans a githubArchive zip op", async () => {
    const file = await makeZip(
      {
        "repositories_000001.json": "[]",
        "repositories/me/rich.git/HEAD": "ref: refs/heads/main\n",
        "repositories/me/rich.git/objects/pack/pack-abc.pack": "pack-bytes",
        "notes.txt": "junk",
      },
      { name: "github-repack.zip" },
    );
    const plan = await planFiles([file]);
    expect(plan.platforms.github).toBe(true);
    expect(plan.ops).toHaveLength(1);
    const op = plan.ops[0];
    expect(op.kind).toBe("githubArchive");
    if (op.kind === "githubArchive") expect(op.format).toBe("zip");
  });

  test("misnamed GitHub tar.gz is content-sniffed; unrelated binary stays unrecognized", async () => {
    if (typeof DecompressionStream === "undefined") return;
    const tar = new File([makeTarGz({ "repositories_000001.json": "[]" })], "download.bin");
    const pdf = new File(["%PDF-1.7 nope"], "doc.pdf");
    const plan = await planFiles([tar, pdf]);
    expect(plan.platforms.github).toBe(true);
    expect(plan.unrecognized).toEqual(["doc.pdf"]);
    expect(plan.ops).toHaveLength(1);
    expect(plan.ops[0].kind).toBe("githubArchive");
  });

  test("planned destNames uniquify two same-named chat zips in one batch", async () => {
    const a = await makeZip({ "WhatsApp Chat with Alex.txt": WA_CHAT_EN }, { name: "chat.zip" });
    const b = await makeZip({ "_chat.txt": WA_CHAT_TR_IOS }, { name: "chat.zip" });
    const plan = await planFiles([a, b]);
    expect(dests(plan.ops)).toEqual(["chat.zip", "chat (2).zip"]);
  });
});

describe("wrapMountFile (WORKERFS names)", () => {
  test("two distinct same-named sources mount under distinct destNames with content intact", async () => {
    const used = new Set<string>();
    const a = new File(["zip-a"], "chat.zip", { type: "application/zip" });
    const b = new File(["zip-bb"], "chat.zip", { type: "application/zip" });
    const ma = wrapMountFile(a, "chat.zip", used);
    const mb = wrapMountFile(b, "chat (2).zip", used);
    expect(ma.name).toBe("chat.zip");
    expect(mb.name).toBe("chat (2).zip");
    expect(await ma.text()).toBe("zip-a");
    expect(await mb.text()).toBe("zip-bb");
  });

  test("a later same-named upload is uniquified against names already mounted", () => {
    const used = new Set<string>(["chat.zip"]);
    const mounted = wrapMountFile(new File(["zip-b"], "chat.zip"), "chat.zip", used);
    expect(mounted.name).toBe("chat (2).zip");
  });

  test("mount identity is stable for a re-sent file and differs for a different upload", () => {
    const op = (source: File) =>
      ({ kind: "mount", platform: "whatsapp", source, mountDir: "/data/whatsapp/chats", destName: "chat.zip", synthFromTxt: false }) as LayoutOp;
    const a = new File(["zip-a"], "chat.zip", { lastModified: 1000 });
    const aAgain = new File(["zip-a"], "chat.zip", { lastModified: 1000 });
    const b = new File(["zip-b-longer"], "chat.zip", { lastModified: 2000 });
    expect(mountIdentityKey(op(a))).toBe(mountIdentityKey(op(aAgain)));
    expect(mountIdentityKey(op(a))).not.toBe(mountIdentityKey(op(b)));
  });

  test("mount identity ignores the uniquified destName (same source re-sent mounts once)", () => {
    const source = new File(["zip-a"], "chat.zip", { lastModified: 1000 });
    const opWith = (destName: string) =>
      ({ kind: "mount", platform: "whatsapp", source, mountDir: "/data/whatsapp/chats", destName, synthFromTxt: false }) as LayoutOp;
    // A duplicate copy in a later cumulative batch gets destName "chat (2).zip"
    // from planFiles uniquification; it must still identity-match the first.
    expect(mountIdentityKey(opWith("chat.zip"))).toBe(mountIdentityKey(opWith("chat (2).zip")));
  });
});
