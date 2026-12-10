import "fake-indexeddb/auto";
import { beforeEach, describe, expect, test } from "bun:test";
import type { BuildConfig } from "../engine/types";
import { SAMPLE_STATS } from "../stats.test";
import { clearBuild, hasBuild, loadBuild, saveBuild, type StoredBuild } from "./index";

const CONFIG: BuildConfig = {
  year: 2026,
  timezone: "Europe/Istanbul",
  language: "tr",
  anonymize_contacts: true,
  // Fake name for tests only — proves `me` round-trips through storage.
  me: { whatsapp: ["Test Person"], instagram: ["test.person"], reddit: "testperson" },
};

function sample(): StoredBuild {
  return {
    savedAt: 1700000000000,
    config: CONFIG,
    result: {
      stats: SAMPLE_STATS,
      warnings: ["mock warning"],
      media: { "media/stickers/x.webp": new Blob(["fake-webp"], { type: "image/webp" }) },
    },
  };
}

describe("IndexedDB build store", () => {
  beforeEach(async () => {
    await clearBuild();
  });

  test("round-trips stats, warnings, config and media blobs; clears", async () => {
    expect(await hasBuild()).toBe(false);
    expect(await loadBuild()).toBeNull();

    await saveBuild(sample());
    expect(await hasBuild()).toBe(true);

    const loaded = await loadBuild();
    expect(loaded).not.toBeNull();
    expect(loaded!.savedAt).toBe(1700000000000);
    expect(loaded!.config).toEqual(CONFIG);
    expect(loaded!.result.warnings).toEqual(["mock warning"]);
    expect(loaded!.result.stats.year).toBe(2026);
    expect(loaded!.result.stats.steam?.spent).toBe(25);

    const blob = loaded!.result.media["media/stickers/x.webp"];
    expect(blob).toBeInstanceOf(Blob);
    expect(blob.type).toBe("image/webp");
    expect(await blob.text()).toBe("fake-webp");

    await clearBuild();
    expect(await hasBuild()).toBe(false);
    expect(await loadBuild()).toBeNull();
  });

  test("saving again overwrites the previous build", async () => {
    await saveBuild(sample());
    const next = sample();
    next.result.warnings = ["second"];
    await saveBuild(next);
    expect((await loadBuild())?.result.warnings).toEqual(["second"]);
  });

  test("a save in flight when clearBuild runs must not resurrect deleted data", async () => {
    // A media blob whose conversion we control: the save is stuck in
    // `blob.arrayBuffer()` while the user deletes everything.
    let release!: (bytes: ArrayBuffer) => void;
    const gate = new Promise<ArrayBuffer>((resolve) => {
      release = resolve;
    });
    const slowBlob = new Blob(["fake-webp"], { type: "image/webp" });
    slowBlob.arrayBuffer = () => gate;
    const pending = saveBuild({
      ...sample(),
      result: { ...sample().result, media: { "media/stickers/x.webp": slowBlob } },
    });
    // Give the save a tick to reach the conversion await, then delete.
    await Promise.resolve();
    await clearBuild();
    release(new TextEncoder().encode("fake-webp").buffer);
    await pending;
    expect(await hasBuild()).toBe(false);
    expect(await loadBuild()).toBeNull();
  });

  test("an older overlapping save must not overwrite a newer completed save", async () => {
    let release!: (bytes: ArrayBuffer) => void;
    const gate = new Promise<ArrayBuffer>((resolve) => {
      release = resolve;
    });
    const slowBlob = new Blob(["old-webp"], { type: "image/webp" });
    slowBlob.arrayBuffer = () => gate;
    const oldSave = saveBuild({
      ...sample(),
      result: { ...sample().result, media: { "media/stickers/x.webp": slowBlob }, warnings: ["old"] },
    });
    await Promise.resolve();
    const newer = sample();
    newer.result.warnings = ["newer"];
    await saveBuild(newer);
    expect((await loadBuild())?.result.warnings).toEqual(["newer"]);
    release(new TextEncoder().encode("old-webp").buffer);
    await oldSave;
    expect((await loadBuild())?.result.warnings).toEqual(["newer"]);
  });

  test("a save started after a clear persists normally", async () => {
    await clearBuild();
    await saveBuild(sample());
    expect(await hasBuild()).toBe(true);
  });
});
