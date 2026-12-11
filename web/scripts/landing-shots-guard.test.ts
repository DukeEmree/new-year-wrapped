import { describe, expect, test } from "bun:test";
import path from "node:path";
import { assertLandingPathSafe } from "./landing-shots-guard.mjs";

const webDir = path.resolve(import.meta.dirname, "..");
const repoDir = path.resolve(webDir, "..");

describe("landing-shots path guard", () => {
  test("refuses the owner's real stats/media/music and repo data dirs", () => {
    for (const forbidden of [
      path.join(webDir, "public", "stats.json"),
      path.join(webDir, "public", "media"),
      path.join(webDir, "public", "media", "stickers", "x.webp"),
      path.join(webDir, "public", "music", "song.mp3"),
      path.join(repoDir, "data", "whatsapp"),
      path.join(repoDir, "out", "review"),
      path.join(repoDir, "config.yaml"),
    ]) {
      expect(() => assertLandingPathSafe(forbidden, webDir)).toThrow("Refusing real-data path");
    }
  });

  test("allows the landing output dir, whitelisted public extras and temp dirs", () => {
    expect(assertLandingPathSafe(path.join(webDir, "public", "landing"), webDir)).toContain("landing");
    expect(assertLandingPathSafe(path.join(webDir, "public", "sfx"), webDir)).toContain("sfx");
    expect(assertLandingPathSafe("/tmp/opencode/ui-parity-before/x.png", webDir)).toContain("ui-parity-before");
  });
});
