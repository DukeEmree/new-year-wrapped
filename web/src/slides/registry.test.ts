import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { SAMPLE_STATS } from "../stats.test";
import { StatsSchema, type Stats } from "../stats";
import { FPS, SLIDES, playableSlides } from "./registry";

const REAL = new URL("../../public/stats.json", import.meta.url).pathname;

describe("slide registry", () => {
  test("IDs are unique and Remotion-compatible, durations 5-10s", () => {
    const ids = SLIDES.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const s of SLIDES) {
      expect(s.id).toMatch(/^[a-z0-9-]+$/);
      expect(s.durationInFrames).toBeGreaterThanOrEqual(5 * FPS);
      expect(s.durationInFrames).toBeLessThanOrEqual(10 * FPS);
    }
  });

  test("skips slides with missing platform data", () => {
    const ids = playableSlides(SAMPLE_STATS).map((s) => s.id);
    expect(ids).toContain("opening");
    expect(ids).toContain("steam-purchases");
    expect(ids).not.toContain("wa-people");
    expect(ids).not.toContain("ig-dms");

    const empty: Stats = { ...SAMPLE_STATS, overall: { ...SAMPLE_STATS.overall, platforms: [] } };
    expect(playableSlides(empty).map((s) => s.id)).not.toContain("platforms");
  });

  test.skipIf(!existsSync(REAL))("local stats.json produces playable slides", () => {
    const stats: Stats = StatsSchema.parse(JSON.parse(readFileSync(REAL, "utf8")));
    expect(playableSlides(stats).length).toBeGreaterThan(0);
  });
});
