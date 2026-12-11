import { describe, expect, test } from "bun:test";
import type { BuildConfig, Progress } from "./types";
import { createMockEngine } from "./mock";
import { SAMPLE_STATS } from "../stats.test";

const CFG: BuildConfig = {
  year: 2025,
  timezone: "Europe/Istanbul",
  language: "en",
  anonymize_contacts: true,
  me: { whatsapp: ["Alex Sample"], instagram: [], reddit: "", github: [] },
};

function fastEngine() {
  return createMockEngine({ runtimeMs: 0, stepMs: 0, loadDemoStats: async () => structuredClone(SAMPLE_STATS) });
}

describe("mock engine", () => {
  test("init reports runtime progress and is idempotent", async () => {
    const engine = fastEngine();
    const seen: Progress[] = [];
    await engine.init((p) => seen.push(p));
    expect(seen.length).toBeGreaterThan(1);
    expect(seen[0].stage).toBe("runtime");
    expect(seen.at(-1)).toEqual({ stage: "runtime", fraction: 1 });

    const again: Progress[] = [];
    await engine.init((p) => again.push(p));
    expect(again).toEqual([{ stage: "runtime", fraction: 1 }]);
  });

  test("addFiles infers platforms from names and lists unrecognized", async () => {
    const engine = fastEngine();
    const scan = await engine.addFiles([
      new File(["x"], "WhatsApp Chat with Alex.zip"),
      new File(["x"], "instagram-export.zip"),
      new File(["x"], "takeout-2025.zip"),
      new File(["x"], "steam-purchase-history.txt"),
      new File(["x"], "mystery.bin"),
    ]);
    expect(scan.platforms.whatsapp.status).toBe("ready");
    expect(scan.platforms.instagram.status).toBe("ready");
    expect(scan.platforms.google.status).toBe("ready");
    expect(scan.platforms.steam.status).toBe("ready");
    expect(scan.platforms.reddit.status).toBe("missing");
    expect(scan.platforms.github.status).toBe("missing");
    expect(scan.unrecognized).toEqual(["mystery.bin"]);

    // Cumulative: a second batch keeps the first.
    const scan2 = await engine.addFiles([new File(["x"], "reddit-data.zip")]);
    expect(scan2.platforms.reddit.status).toBe("ready");
    expect(scan2.platforms.whatsapp.status).toBe("ready");
  });

  test("candidates returns the fixed fake list filtered by detected platforms", async () => {
    const engine = fastEngine();
    await engine.addFiles([new File(["x"], "WhatsApp Chat.zip")]);
    const c = await engine.candidates({ year: 2025, timezone: "Europe/Istanbul" });
    expect(c.whatsapp.length).toBeGreaterThan(0);
    expect(c.instagram).toEqual([]);
    expect(c.reddit).toEqual([]);
    expect(c.github).toEqual([]);
  });

  test("GitHub tar.gz is detected; candidates carry emails only then; build walks the github stage", async () => {
    const engine = fastEngine();
    const scan = await engine.addFiles([new File(["x"], "github-export.tar.gz")]);
    expect(scan.platforms.github.status).toBe("ready");
    const c = await engine.candidates({ year: 2025, timezone: "Europe/Istanbul" });
    expect(c.github).toEqual(["alex.sample@example.com", "sam.sample@example.com"]);
    const stages: string[] = [];
    await engine.build(CFG, (p) => stages.push(p.stage));
    expect(stages).toContain("github");
  });

  test("peopleCandidates returns fake direct chats filtered by detected platforms", async () => {
    const engine = fastEngine();
    await engine.addFiles([new File(["x"], "WhatsApp Chat.zip")]);
    const onlyWa = await engine.peopleCandidates({
      year: 2025,
      timezone: "Europe/Istanbul",
      me: { whatsapp: ["Alex Sample"], instagram: [], reddit: "", github: [] },
    });
    expect(onlyWa.whatsapp).toEqual([{ name: "Sam Sample", count: 7 }]);
    expect(onlyWa.instagram).toEqual([]);

    await engine.addFiles([new File(["x"], "instagram-export.zip")]);
    const both = await engine.peopleCandidates({
      year: 2025,
      timezone: "Europe/Istanbul",
      me: { whatsapp: ["Alex Sample"], instagram: [], reddit: "" },
    });
    expect(both.instagram).toEqual([
      { folder: "sam_sample_111", title: "Sam Sample", others: ["Sam Sample"], count: 3 },
    ]);
  });

  test("build walks stages and returns demo stats (year applied) + sticker blob", async () => {
    const engine = fastEngine();
    await engine.addFiles([new File(["x"], "WhatsApp Chat.zip")]);
    const stages: string[] = [];
    const result = await engine.build(CFG, (p) => stages.push(p.stage));
    expect(result.stats.year).toBe(2025);
    expect(result.stats.steam?.spent).toBe(25);
    expect(result.warnings).toEqual([]);
    const blob = result.media["media/stickers/mock-sticker.webp"];
    expect(blob).toBeInstanceOf(Blob);
    expect(blob.size).toBeGreaterThan(0);
    expect(stages[0]).toBe("runtime");
    expect(stages.at(-1)).toBe("done");
    expect(stages).toContain("whatsapp");
  });

  test("reset clears files so the next scan is empty", async () => {
    const engine = fastEngine();
    await engine.addFiles([new File(["x"], "WhatsApp Chat.zip")]);
    await engine.reset();
    const scan = await engine.addFiles([]);
    expect(scan.platforms.whatsapp.status).toBe("missing");
    expect(scan.unrecognized).toEqual([]);
    expect(scan.rejected).toEqual([]);
  });

  test("reset is soft: the runtime stays loaded (init is a cheap no-op afterwards)", async () => {
    const engine = fastEngine();
    await engine.init();
    await engine.addFiles([new File(["x"], "WhatsApp Chat.zip")]);
    await engine.reset();
    const seen: Progress[] = [];
    await engine.init((p) => seen.push(p));
    expect(seen).toEqual([{ stage: "runtime", fraction: 1 }]);
    // And the engine is usable again immediately after the reset.
    const scan = await engine.addFiles([new File(["x"], "reddit-data.zip")]);
    expect(scan.platforms.reddit.status).toBe("ready");
    expect(scan.platforms.whatsapp.status).toBe("missing");
  });
});
