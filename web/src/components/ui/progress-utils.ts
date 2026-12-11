/**
 * Clamp a percentage to 0–100. Non-finite input (NaN/Infinity from a
 * mid-flight progress fraction) is treated as 0 rather than rendering
 * `NaN%` width / aria-valuenow.
 */
export function clampProgressValue(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(100, Math.max(0, Math.round(value)));
}
