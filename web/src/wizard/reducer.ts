/**
 * Wizard state machine: pure reducer (unit-tested) + step validation.
 * Back/forward navigation only moves `step`; every answer is kept.
 */
import type { BuildConfig, Candidates, Progress, ScanResult } from "../engine/types";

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
  warnings: string[];
  buildError: string | null;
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
  | { type: "BUILD_DONE"; warnings: string[] }
  | { type: "BUILD_ERROR"; message: string }
  | { type: "BUILD_RESET" };

function withStep(state: WizardState, stepIndex: number): WizardState {
  const clamped = Math.max(0, Math.min(STEP_IDS.length - 1, stepIndex));
  return { ...state, stepIndex: clamped, step: STEP_IDS[clamped] };
}

function toggle(list: string[], name: string): string[] {
  return list.includes(name) ? list.filter((n) => n !== name) : [...list, name];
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
      return Number.isInteger(state.year) && state.year >= 2000 && state.year <= 2100 && state.timezone.trim().length > 0;
    default:
      return true;
  }
}

export function buildConfigFromState(state: WizardState): BuildConfig {
  return {
    year: state.year,
    timezone: state.timezone,
    language: state.language,
    anonymize_contacts: state.anonymize,
    me: {
      whatsapp: state.skipMe ? [] : [...state.meWhatsapp],
      instagram: state.skipMe ? [] : [...state.meInstagram],
      reddit: state.skipMe ? "" : state.meReddit,
    },
  };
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
      return { ...state, files: action.files };
    case "SET_SCAN":
      return { ...state, scan: action.scan };
    case "SET_STEAM_TEXT":
      return { ...state, steamText: action.text };
    case "SET_YEAR":
      return { ...state, year: action.year };
    case "SET_TIMEZONE":
      return { ...state, timezone: action.timezone };
    case "SET_LANGUAGE":
      return { ...state, language: action.language };
    case "SET_CANDIDATES":
      return { ...state, candidates: action.candidates };
    case "TOGGLE_WHATSAPP_ME":
      return { ...state, skipMe: false, meWhatsapp: toggle(state.meWhatsapp, action.name) };
    case "TOGGLE_INSTAGRAM_ME":
      return { ...state, skipMe: false, meInstagram: toggle(state.meInstagram, action.name) };
    case "SET_REDDIT_ME":
      return { ...state, skipMe: false, meReddit: action.name };
    case "SKIP_ME":
      return { ...state, skipMe: true, meWhatsapp: [], meInstagram: [], meReddit: "" };
    case "SET_ANONYMIZE":
      return { ...state, anonymize: action.anonymize };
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
      return { ...state, buildState: "done", warnings: action.warnings, buildProgress: { stage: "done", fraction: 1 } };
    case "BUILD_ERROR":
      return { ...state, buildState: "error", buildError: action.message };
    case "BUILD_RESET":
      return { ...state, buildState: "idle", buildError: null, buildProgress: null, warnings: [] };
    default:
      return state;
  }
}
