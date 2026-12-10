import { describe, expect, test } from "bun:test";
import { en } from "./en";
import { tr } from "./tr";
import { detectLocale, fill } from "./index";

function keysOf(obj: Record<string, unknown>, prefix = ""): string[] {
  return Object.entries(obj).flatMap(([k, v]) =>
    v !== null && typeof v === "object" ? keysOf(v as Record<string, unknown>, `${prefix}${k}.`) : [`${prefix}${k}`],
  );
}

describe("i18n dictionaries", () => {
  test("en and tr have identical key sets", () => {
    expect(keysOf(tr).sort()).toEqual(keysOf(en).sort());
  });

  test("no empty strings in either dictionary", () => {
    for (const dict of [en, tr]) {
      for (const [k, v] of Object.entries(dict)) {
        expect(typeof v === "string" && v.trim().length > 0, k).toBe(true);
      }
    }
  });

  test("detectLocale: stored wins, then tr*, else en", () => {
    expect(detectLocale("en", "tr-TR")).toBe("en");
    expect(detectLocale("tr", "en-US")).toBe("tr");
    expect(detectLocale(null, "tr-TR")).toBe("tr");
    expect(detectLocale(null, "tr")).toBe("tr");
    expect(detectLocale(null, "en-US")).toBe("en");
    expect(detectLocale(null, undefined)).toBe("en");
    expect(detectLocale("de", "fr-FR")).toBe("en");
  });

  test("fill replaces placeholders", () => {
    expect(fill("{n} selected", { n: 3 })).toBe("3 selected");
  });
});
