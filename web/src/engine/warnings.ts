/**
 * Structured build warnings: normalization (legacy plain strings and
 * untrusted producer output -> BuildWarning[]) and localized rendering
 * (known codes from the site dictionaries, English `text` fallback).
 */
import type { Dictionary } from "../i18n/en";
import { fill } from "../i18n/index";
import type { BuildWarning } from "./types";

/** Warning codes emitted by pipeline/wrapped/web.py -> dictionary keys. */
export const WARNING_CODE_KEYS = {
  whatsapp_candidates: "buildWarningWhatsappCandidates",
  instagram_candidates: "buildWarningInstagramCandidates",
  reddit_candidate: "buildWarningRedditCandidate",
  whatsapp_unmatched: "buildWarningUnmatchedWhatsapp",
  instagram_unmatched: "buildWarningUnmatchedInstagram",
  voice_note_durations: "buildWarningVoiceNotes",
  no_whatsapp_zips: "buildWarningNoWhatsappZips",
  github_no_email: "buildWarningGithubNoEmail",
  github_no_commits: "buildWarningGithubNoCommits",
  github_unmatched: "buildWarningGithubUnmatched",
  section_null: "buildWarningSectionNull",
} as const satisfies Record<string, keyof Dictionary>;

export type WarningCode = keyof typeof WARNING_CODE_KEYS;

/**
 * Coerce unknown warning data (a fresh Python build, a legacy IndexedDB
 * record with plain strings, a mock) into BuildWarning[]. Strings become
 * `{ text }`; objects keep a string code, string/number params and text.
 * Entries with no usable text and no code are dropped.
 */
export function normalizeBuildWarnings(raw: unknown): BuildWarning[] {
  if (!Array.isArray(raw)) return [];
  const out: BuildWarning[] = [];
  for (const entry of raw) {
    if (typeof entry === "string") {
      if (entry) out.push({ text: entry });
      continue;
    }
    if (!entry || typeof entry !== "object") continue;
    const obj = entry as Record<string, unknown>;
    const text = typeof obj.text === "string" ? obj.text : "";
    const code = typeof obj.code === "string" && obj.code ? obj.code : undefined;
    if (!text && !code) continue;
    const params: Record<string, string | number> = {};
    if (obj.params && typeof obj.params === "object" && !Array.isArray(obj.params)) {
      for (const [k, v] of Object.entries(obj.params as Record<string, unknown>)) {
        if (typeof v === "string" || (typeof v === "number" && Number.isFinite(v))) params[k] = v;
      }
    }
    out.push({ ...(code ? { code } : {}), ...(Object.keys(params).length ? { params } : {}), text });
  }
  return out;
}

/** Render one warning in the current UI language; unknown codes use `text`. */
export function renderBuildWarning(warning: BuildWarning, t: Dictionary): string {
  const key = warning.code && warning.code in WARNING_CODE_KEYS ? WARNING_CODE_KEYS[warning.code as WarningCode] : undefined;
  if (!key) return warning.text;
  return fill(t[key], warning.params ?? {});
}
