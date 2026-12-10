import { describe, expect, test } from "bun:test";
import { GUIDE_PLATFORMS, guideHref, guideSectionId, isGuideRoute, parseGuidePlatform } from "./route";

describe("guide route parsing", () => {
  test("#/guide is the guide top", () => {
    expect(isGuideRoute("#/guide")).toBe(true);
    expect(parseGuidePlatform("#/guide")).toBeNull();
  });

  test("#/guide/<platform> deep-links every platform", () => {
    for (const p of GUIDE_PLATFORMS) {
      expect(isGuideRoute(`#/guide/${p}`)).toBe(true);
      expect(parseGuidePlatform(`#/guide/${p}`)).toBe(p);
    }
  });

  test("unknown platform falls back to the top", () => {
    expect(isGuideRoute("#/guide/myspace")).toBe(true);
    expect(parseGuidePlatform("#/guide/myspace")).toBeNull();
    expect(parseGuidePlatform("#/guide/")).toBeNull();
  });

  test("trailing slash and ?query are tolerated", () => {
    expect(parseGuidePlatform("#/guide/instagram/")).toBe("instagram");
    expect(parseGuidePlatform("#/guide/steam?theme=wrapped")).toBe("steam");
    expect(parseGuidePlatform("#/guide?x=1")).toBeNull();
  });

  test("non-guide hashes are not guide routes", () => {
    for (const h of ["#/", "#/demo", "#/create", "#/play", "#/guidebook", "#/guides", ""]) {
      expect(isGuideRoute(h), h).toBe(false);
      expect(parseGuidePlatform(h), h).toBeNull();
    }
  });

  test("hrefs round-trip through the parser", () => {
    expect(guideHref()).toBe("#/guide");
    for (const p of GUIDE_PLATFORMS) {
      expect(parseGuidePlatform(guideHref(p))).toBe(p);
      expect(guideSectionId(p)).toBe(`guide-${p}`);
    }
  });
});
