import { describe, expect, test } from "bun:test";
import { barFill, step, zoneAt } from "./nav";

describe("Story navigation", () => {
  test("left 30% goes back, rest advances", () => {
    expect(zoneAt(0, 400)).toBe("prev");
    expect(zoneAt(119, 400)).toBe("prev");
    expect(zoneAt(120, 400)).toBe("next");
    expect(zoneAt(399, 400)).toBe("next");
  });

  test("next finishes after last slide", () => {
    expect(step(0, 3, "next")).toEqual({ index: 1, finished: false });
    expect(step(2, 3, "next")).toEqual({ index: 2, finished: true });
  });

  test("prev stays on first slide", () => {
    expect(step(2, 3, "prev")).toEqual({ index: 1, finished: false });
    expect(step(0, 3, "prev")).toEqual({ index: 0, finished: false });
  });

  test("progress bar fill", () => {
    expect([0, 1, 2].map((b) => barFill(b, 1, 0.4))).toEqual([1, 0.4, 0]);
    expect(barFill(1, 1, 1.7)).toBe(1);
    expect(barFill(1, 1, -1)).toBe(0);
  });
});
