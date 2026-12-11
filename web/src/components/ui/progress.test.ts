import { describe, expect, test } from "bun:test";
import { clampProgressValue } from "./progress-utils";

describe("clampProgressValue", () => {
  test("passes through in-range percentages (rounded)", () => {
    expect(clampProgressValue(0)).toBe(0);
    expect(clampProgressValue(42.4)).toBe(42);
    expect(clampProgressValue(42.6)).toBe(43);
    expect(clampProgressValue(100)).toBe(100);
  });

  test("clamps out-of-range values", () => {
    expect(clampProgressValue(-5)).toBe(0);
    expect(clampProgressValue(150)).toBe(100);
  });

  test("treats non-finite values as 0", () => {
    expect(clampProgressValue(Number.NaN)).toBe(0);
    expect(clampProgressValue(Number.POSITIVE_INFINITY)).toBe(0);
    expect(clampProgressValue(Number.NEGATIVE_INFINITY)).toBe(0);
  });
});
