import { describe, expect, test } from "bun:test";
import { en } from "../i18n/en";
import { tr } from "../i18n/tr";
import { normalizeBuildWarnings, renderBuildWarning } from "./warnings";

describe("normalizeBuildWarnings", () => {
  test("legacy plain strings become {text} (IndexedDB backward compatibility)", () => {
    expect(normalizeBuildWarnings(["Pick your name…", "Other warning"])).toEqual([
      { text: "Pick your name…" },
      { text: "Other warning" },
    ]);
  });

  test("structured items keep code/params/text; unknown items keep text only", () => {
    expect(
      normalizeBuildWarnings([
        { code: "whatsapp_candidates", params: { n: 2 }, text: "Pick… (2 candidate(s) found)." },
        { text: "Something else entirely" },
      ]),
    ).toEqual([
      { code: "whatsapp_candidates", params: { n: 2 }, text: "Pick… (2 candidate(s) found)." },
      { text: "Something else entirely" },
    ]);
  });

  test("garbage entries and non-string/number params are dropped", () => {
    expect(normalizeBuildWarnings([null, 42, {}, { code: 7 }, "ok", { code: "x", params: { a: true, b: "s", c: 1.5 }, text: "t" }])).toEqual([
      { text: "ok" },
      { code: "x", params: { b: "s", c: 1.5 }, text: "t" },
    ]);
    expect(normalizeBuildWarnings(undefined)).toEqual([]);
    expect(normalizeBuildWarnings("nope")).toEqual([]);
  });
});

describe("renderBuildWarning", () => {
  test("known codes render localized templates with params (en + tr)", () => {
    const w = { code: "whatsapp_candidates", params: { n: 2 }, text: "Pick… (2 candidate(s) found)." };
    expect(renderBuildWarning(w, en)).toBe('Pick your WhatsApp display name in “Who are you?” to separate your messages (2 candidate(s) found).');
    expect(renderBuildWarning(w, tr)).toBe("Mesajlarını ayırmak için “Kimsin?” adımında WhatsApp görünen adını seç (2 aday bulundu).");
  });

  test("section_null renders its message param in both languages", () => {
    const w = { code: "section_null", params: { message: "Steam: no purchases found in 2026" }, text: "Steam: no purchases found in 2026." };
    expect(renderBuildWarning(w, en)).toBe("Steam: no purchases found in 2026.");
    expect(renderBuildWarning(w, tr)).toBe("Steam: no purchases found in 2026.");
  });

  test("unknown warnings fall back to text in both languages", () => {
    expect(renderBuildWarning({ text: "Totally new warning" }, en)).toBe("Totally new warning");
    expect(renderBuildWarning({ text: "Totally new warning" }, tr)).toBe("Totally new warning");
    expect(renderBuildWarning({ code: "future_code", params: { n: 1 }, text: "Future text" }, tr)).toBe("Future text");
  });

  test("every known code has en/tr templates (no placeholders left for well-formed params)", () => {
    const cases = [
      { code: "whatsapp_candidates", params: { n: 1 }, text: "x" },
      { code: "instagram_candidates", params: { n: 1 }, text: "x" },
      { code: "reddit_candidate", text: "x" },
      { code: "whatsapp_unmatched", text: "x" },
      { code: "instagram_unmatched", text: "x" },
      { code: "voice_note_durations", text: "x" },
      { code: "no_whatsapp_zips", text: "x" },
      { code: "section_null", params: { message: "m" }, text: "x" },
    ];
    for (const w of cases) {
      expect(renderBuildWarning(w, en), w.code).not.toContain("{");
      expect(renderBuildWarning(w, tr), w.code).not.toContain("{");
      expect(renderBuildWarning(w, en), w.code).not.toBe("x");
    }
  });
});
