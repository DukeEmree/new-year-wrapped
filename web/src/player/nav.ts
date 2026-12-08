/** Pure Story Player navigation logic (tested with `bun test`). */

export type Direction = "prev" | "next";

/** Left 30% of the screen goes back; the rest advances */
export const PREV_ZONE = 0.3;
/** Pressing longer than this pauses instead of stepping */
export const HOLD_MS = 220;

export function zoneAt(x: number, width: number): Direction {
  return x < width * PREV_ZONE ? "prev" : "next";
}

export function step(index: number, count: number, dir: Direction): { index: number; finished: boolean } {
  if (dir === "next") {
    return index + 1 < count ? { index: index + 1, finished: false } : { index, finished: true };
  }
  return { index: Math.max(0, index - 1), finished: false };
}

export function barFill(bar: number, current: number, progress: number): number {
  if (bar < current) return 1;
  if (bar > current) return 0;
  return Math.min(1, Math.max(0, progress));
}
