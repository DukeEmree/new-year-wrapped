import { expect, test } from "bun:test";
import { dateRange, dayMonth, formatClock, formatCurrency, formatDuration, formatNumber, formatPercent, monthName } from "./utils";

test("number, percent, and currency formatting", () => {
  expect(formatNumber(12345)).toBe("12,345");
  expect(formatPercent(33, 100)).toBe("33%");
  expect(formatPercent(0, 0)).toBe("0%");
  expect(formatCurrency(24.5, "USD")).toBe("$24.50");
  expect(formatCurrency(19.99, "EUR")).toBe("€19.99");
});

test("dates and durations", () => {
  expect(monthName("2026-07-23T22:57:13")).toBe("July");
  expect(dayMonth("2026-04-09")).toBe("April 9");
  expect(dateRange("2026-04-09", "2026-04-21")).toBe("April 9 to April 21");
  expect(formatDuration(45)).toBe("45 sec");
  expect(formatDuration(480)).toBe("8 min");
  expect(formatClock(177)).toBe("2:57");
});
