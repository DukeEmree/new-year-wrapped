import { describe, expect, test } from "bun:test";
import { isBoxInsideViewport, shouldCloseSheetAfterAction } from "./playerToolbarSheet";

describe("shouldCloseSheetAfterAction", () => {
  test("exports keep the sheet open so progress/cancel stay reachable", () => {
    expect(shouldCloseSheetAfterAction("export")).toBe(false);
  });

  test("instant, theme and navigation actions close the sheet", () => {
    expect(shouldCloseSheetAfterAction("instant")).toBe(true);
    expect(shouldCloseSheetAfterAction("theme")).toBe(true);
    expect(shouldCloseSheetAfterAction("navigation")).toBe(true);
  });
});

describe("isBoxInsideViewport", () => {
  const viewport = { width: 360, height: 740 };

  test("accepts a box fully inside, including flush edges", () => {
    expect(isBoxInsideViewport({ x: 0, y: 0, width: 360, height: 740 }, viewport)).toBe(true);
    expect(isBoxInsideViewport({ x: 300, y: 680, width: 60, height: 60 }, viewport)).toBe(true);
  });

  test("rejects boxes clipped on any edge", () => {
    // Left-clipped (the justify-end overflow bug): x < 0
    expect(isBoxInsideViewport({ x: -20, y: 10, width: 60, height: 40 }, viewport)).toBe(false);
    expect(isBoxInsideViewport({ x: 320, y: 10, width: 60, height: 40 }, viewport)).toBe(false);
    expect(isBoxInsideViewport({ x: 10, y: -1, width: 60, height: 40 }, viewport)).toBe(false);
    expect(isBoxInsideViewport({ x: 10, y: 720, width: 60, height: 40 }, viewport)).toBe(false);
  });

  test("rejects empty boxes", () => {
    expect(isBoxInsideViewport({ x: 10, y: 10, width: 0, height: 40 }, viewport)).toBe(false);
    expect(isBoxInsideViewport({ x: 10, y: 10, width: 60, height: 0 }, viewport)).toBe(false);
  });
});
