/**
 * Wizard state machine: pure reducer (unit-tested) + step validation.
 * Back/forward navigation only moves `step`; every answer is kept.
 */
import type { BuildConfig, BuildWarning, Candidates, Progress, ScanResult } from "../engine/types";
import { normalizeBuildWarnings } from "../engine/warnings";

export const STEP_IDS = ["files", "year", "language", "who", "privacy", "build"] as const;
export type StepId = (typeof STEP_IDS)[number];

export type RuntimeState = "idle" | "loading" | "ready" | "error";
export type BuildState = "idle" | "building" | "done" | "error";

export type WizardState = {
  stepIndex: number;
  step: StepId;
  files: File[];
  scan: ScanResult | null;
  steamText: string;
  year: number;
  timezone: string;
  language: BuildConfig["language"];
  candidates: Candidates | null;
  meWhatsapp: string[];
  meInstagram: string[];
  meReddit: string;
  skipMe: boolean;
  anonymize: boolean;
  runtime: RuntimeState;
  runtimeProgress: Progress | null;
  runtimeError: boolean;
  buildState: BuildState;
  buildProgress: Progress | null;
  warnings: BuildWarning[];
  buildError: string | null;
  /** True after a build finished for answers the user changed mid-build (result not shown as done). */
  buildStale: boolean;
};

/**
 * Default Wrapped year: the previous year until Nov 1, the current year after.
 * (A Wrapped for the year still in progress only makes sense near its end.)
 */
export function defaultYear(now: Date = new Date()): number {
  return now.getMonth() >= 10 ? now.getFullYear() : now.getFullYear() - 1;
}

export function browserTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
}

/** True only for real IANA time zones (`Intl.supportedValuesOf("timeZone")`, plus "UTC"). */
let knownTimezones: Set<string> | null = null;
export function isValidTimezone(tz: string): boolean {
  const value = tz.trim();
  if (!value) return false;
  if (value === "UTC") return true;
  if (knownTimezones === null) {
    try {
      const supported = (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf;
      knownTimezones = new Set(supported?.("timeZone") ?? []);
    } catch {
      knownTimezones = new Set();
    }
  }
  if (knownTimezones.size > 0) return knownTimezones.has(value);
  // Older engines without supportedValuesOf: probe the platform parser.
  try {
    Intl.DateTimeFormat(undefined, { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

export function initialWizardState(now: Date = new Date(), timezone: string = browserTimezone()): WizardState {
  return {
    stepIndex: 0,
    step: STEP_IDS[0],
    files: [],
    scan: null,
    steamText: "",
    year: defaultYear(now),
    timezone,
    language: "auto",
    candidates: null,
    meWhatsapp: [],
    meInstagram: [],
    meReddit: "",
    skipMe: false,
    anonymize: true,
    runtime: "idle",
    runtimeProgress: null,
    runtimeError: false,
    buildState: "idle",
    buildProgress: null,
    warnings: [],
    buildError: null,
    buildStale: false,
  };
}

export type WizardAction =
  | { type: "NEXT" }
  | { type: "BACK" }
  | { type: "GOTO"; stepIndex: number }
  | { type: "SET_FILES"; files: File[] }
  | { type: "SET_SCAN"; scan: ScanResult }
  | { type: "SET_STEAM_TEXT"; text: string }
  | { type: "SET_YEAR"; year: number }
  | { type: "SET_TIMEZONE"; timezone: string }
  | { type: "SET_LANGUAGE"; language: BuildConfig["language"] }
  | { type: "SET_CANDIDATES"; candidates: Candidates }
  | { type: "TOGGLE_WHATSAPP_ME"; name: string }
  | { type: "TOGGLE_INSTAGRAM_ME"; name: string }
  | { type: "SET_REDDIT_ME"; name: string }
  | { type: "SKIP_ME" }
  | { type: "SET_ANONYMIZE"; anonymize: boolean }
  | { type: "RUNTIME_PROGRESS"; progress: Progress }
  | { type: "RUNTIME_READY" }
  | { type: "RUNTIME_ERROR" }
  | { type: "BUILD_PROGRESS"; progress: Progress }
  | { type: "BUILD_DONE"; warnings: BuildWarning[] }
  | { type: "BUILD_ERROR"; message: string }
  | { type: "BUILD_STALE" }
  | { type: "BUILD_RESET" };

function withStep(state: WizardState, stepIndex: number): WizardState {
  const clamped = Math.max(0, Math.min(STEP_IDS.length - 1, stepIndex));
  return { ...state, stepIndex: clamped, step: STEP_IDS[clamped] };
}

function toggle(list: string[], name: string): string[] {
  return list.includes(name) ? list.filter((n) => n !== name) : [...list, name];
}

/**
 * Changing any build-affecting answer after a finished (or failed) build
 * discards that build's state, so the build step shows a fresh "Build"
 * action instead of stale warnings/progress. An in-progress build is
 * left untouched.
 */
function buildReset(state: WizardState): Partial<WizardState> {
  return state.buildState === "done" || state.buildState === "error"
    ? { buildState: "idle", buildError: null, buildProgress: null, warnings: [], buildStale: false }
    : { buildStale: false };
}

/** Per-step gate for the Continue button. The "who" step is always passable (skip is allowed). */
export function canProceed(state: WizardState): boolean {
  switch (state.step) {
    case "files":
      return (
        state.scan != null &&
        Object.values(state.scan.platforms).some((p) => p.status !== "missing")
      );
    case "year":
      return Number.isInteger(state.year) && state.year >= 2000 && state.year <= 2100 && isValidTimezone(state.timezone);
    default:
      return true;
  }
}

export function buildConfigFromState(state: WizardState): BuildConfig {
  return {
    year: state.year,
    timezone: state.timezone.trim(),
    language: state.language,
    anonymize_contacts: state.anonymize,
    me: {
      whatsapp: state.skipMe ? [] : [...state.meWhatsapp],
      instagram: state.skipMe ? [] : [...state.meInstagram],
      reddit: state.skipMe ? "" : state.meReddit,
    },
  };
}

/**
 * Fingerprint of everything that affects a build: the mapped BuildConfig
 * plus the uploaded file set (name/size/mtime). Wizard compares the
 * signature captured at build start with the current one when the build
 * finishes; a mismatch means the user changed answers mid-build and the
 * result must not be shown as done for the new answers.
 */
export function buildSignature(state: WizardState): string {
  return JSON.stringify({
    config: buildConfigFromState(state),
    files: state.files.map((f) => `${f.name}:${f.size}:${f.lastModified}`),
  });
}

export function wizardReducer(state: WizardState, action: WizardAction): WizardState {
  switch (action.type) {
    case "NEXT":
      return canProceed(state) ? withStep(state, state.stepIndex + 1) : state;
    case "BACK":
      return withStep(state, state.stepIndex - 1);
    case "GOTO":
      // Only backwards jumps via the stepper; forward still goes through validation.
      return action.stepIndex < state.stepIndex ? withStep(state, action.stepIndex) : state;
    case "SET_FILES":
      // New exports invalidate the previous scan (Next stays disabled until
      // the new scan arrives; a failed scan never re-enables it) and any
      // candidates fetched for the previous file set.
      return { ...state, ...buildReset(state), files: action.files, scan: null, candidates: null };
    case "SET_SCAN":
      return { ...state, scan: action.scan };
    case "SET_STEAM_TEXT":
      return { ...state, steamText: action.text };
    case "SET_YEAR":
      return { ...state, ...buildReset(state), year: action.year, candidates: null };
    case "SET_TIMEZONE":
      return { ...state, ...buildReset(state), timezone: action.timezone, candidates: null };
    case "SET_LANGUAGE":
      return { ...state, ...buildReset(state), language: action.language };
    case "SET_CANDIDATES":
      return { ...state, candidates: action.candidates };
    case "TOGGLE_WHATSAPP_ME":
      return { ...state, ...buildReset(state), skipMe: false, meWhatsapp: toggle(state.meWhatsapp, action.name) };
    case "TOGGLE_INSTAGRAM_ME":
      return { ...state, ...buildReset(state), skipMe: false, meInstagram: toggle(state.meInstagram, action.name) };
    case "SET_REDDIT_ME":
      return { ...state, ...buildReset(state), skipMe: false, meReddit: action.name };
    case "SKIP_ME":
      return { ...state, ...buildReset(state), skipMe: true, meWhatsapp: [], meInstagram: [], meReddit: "" };
    case "SET_ANONYMIZE":
      return { ...state, ...buildReset(state), anonymize: action.anonymize };
    case "RUNTIME_PROGRESS":
      // Only runtime-stage progress drives the runtime indicator (scan/build
      // progress reuses this action shape via their own dispatches), and a
      // ready runtime never falls back to "loading".
      if (action.progress.stage !== "runtime") return state;
      return {
        ...state,
        runtime: state.runtime === "ready" ? "ready" : "loading",
        runtimeProgress: action.progress,
        runtimeError: false,
      };
    case "RUNTIME_READY":
      return { ...state, runtime: "ready", runtimeError: false, runtimeProgress: { stage: "runtime", fraction: 1 } };
    case "RUNTIME_ERROR":
      return { ...state, runtime: "error", runtimeError: true };
    case "BUILD_PROGRESS":
      return { ...state, buildState: "building", buildError: null, buildProgress: action.progress };
    case "BUILD_DONE":
      return { ...state, buildState: "done", buildStale: false, warnings: normalizeBuildWarnings(action.warnings), buildProgress: { stage: "done", fraction: 1 } };
    case "BUILD_ERROR":
      return { ...state, buildState: "error", buildError: action.message };
    case "BUILD_STALE":
      return { ...state, buildState: "idle", buildStale: true, buildError: null, buildProgress: null, warnings: [] };
    case "BUILD_RESET":
      return { ...state, buildState: "idle", buildError: null, buildProgress: null, warnings: [], buildStale: false };
    default:
      return state;
  }
}
