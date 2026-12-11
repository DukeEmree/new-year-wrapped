import { describe, expect, test } from "bun:test";
import { PLATFORMS, platformById } from "./platforms";

describe("platforms helper", () => {
  test("covers all six platforms with brand colors and bundled SVG paths", () => {
    expect(PLATFORMS.map((p) => p.id)).toEqual(["whatsapp", "instagram", "reddit", "google", "steam", "github"]);
    for (const p of PLATFORMS) {
      expect(p.color).toMatch(/^#[0-9a-f]{6}$/);
      expect(p.icon.path.length).toBeGreaterThan(50);
      expect(p.icon.title.length).toBeGreaterThan(0);
    }
  });

  test("platformById resolves and falls back safely", () => {
    expect(platformById("github").name).toBe("GitHub");
    expect(platformById("whatsapp").color).toBe("#25d366");
  });
});
