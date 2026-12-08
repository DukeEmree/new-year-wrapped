/** Shared formatting and frame-driven progress helpers for slides. */
import { Easing, interpolate } from "remotion";
import { useLocalFrame } from "./world";

const fmt = new Intl.NumberFormat("en-US");
export const formatNumber = (n: number) => fmt.format(n);

/** 0..1 with exponential ease-out starting at `start` over `duration` frames */
export function useProgress(start: number, duration: number): number {
  return progressAt(useLocalFrame(), start, duration);
}

/** Pure version of useProgress for loops */
export function progressAt(frame: number, start: number, duration: number): number {
  if (frame >= start + duration) return 1;
  return interpolate(frame, [start, start + duration], [0, 1], {
    easing: Easing.out(Easing.exp),
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
}

/** Percentage formatted in English: "63%" */
export const formatPercent = (part: number, whole: number) => `${whole > 0 ? Math.round((100 * part) / whole) : 0}%`;

/** Currency formatting (USD, EUR, GBP, TRY, etc.) */
export function formatCurrency(amount: number, currency = "USD"): string {
  try {
    return new Intl.NumberFormat("en-US", { style: "currency", currency, minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(amount);
  } catch {
    return `${currency} ${amount.toFixed(2)}`;
  }
}

export const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

/** "2026-07-23T22:57:13" -> month index (0..11; pipeline writes local time) */
const monthOf = (iso: string) => Number(iso.slice(5, 7)) - 1;
export const monthName = (iso: string) => MONTHS[monthOf(iso)];
const dayOf = (iso: string) => Number(iso.slice(8, 10));

/** "2026-04-09" -> "April 9" */
export const dayMonth = (iso: string) => `${monthName(iso)} ${dayOf(iso)}`;

/** "2026-04-09", "2026-04-21" -> "April 9 to April 21" */
export const dateRange = (start: string, end: string) => `${dayMonth(start)} to ${dayMonth(end)}`;

/** Seconds -> "8 min" / "45 sec" */
export function formatDuration(seconds: number): string {
  if (seconds < 90) return `${Math.round(seconds)} sec`;
  return `${Math.round(seconds / 60)} min`;
}

/** Seconds -> "2:57" */
export function formatClock(seconds: number): string {
  const s = Math.round(seconds);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** Share of activity between 00:00 and 04:59 */
export const nightShare = (hours: number[]) =>
  formatPercent(hours.slice(0, 5).reduce((a, b) => a + b, 0), hours.reduce((a, b) => a + b, 0));

export const peakHour = (hours: number[]) => hours.indexOf(Math.max(...hours));
