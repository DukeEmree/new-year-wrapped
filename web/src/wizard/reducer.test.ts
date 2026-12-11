import { describe, expect, test } from "bun:test";
import type { ScanResult } from "../engine/types";
import {
  STEP_IDS,
  buildConfigFromState,
  buildSignature,
  canProceed,
  defaultYear,
  initialWizardState,
  wizardReducer,
  type WizardState,
} from "./reducer";

const SCAN: ScanResult = {
  platforms: {
    whatsapp: { status: "ready", detail: { files: 1 } },
    instagram: { status: "missing", detail: { files: 0 } },
    reddit: { status: "missing", detail: { files: 0 } },
    google: { status: "missing", detail: { files: 0 } },
    steam: { status: "missing", detail: { files: 0 } },
  },
  unrecognized: [],
};

function at(stepIndex: number, over: Partial<WizardState> = {}): WizardState {
  const base = initialWizardState(new Date(2026, 0, 15), "Europe/Istanbul");
  return { ...base, ...over, stepIndex, step: STEP_IDS[stepIndex] };
}

describe("defaultYear", () => {
  test("before Nov 1 -> previous year; from Nov 1 -> current year", () => {
    expect(defaultYear(new Date(2026, 0, 1))).toBe(2025);
    expect(defaultYear(new Date(2026, 9, 31))).toBe(2025); // Oct 31
    expect(defaultYear(new Date(2026, 10, 1))).toBe(2026); // Nov 1
    expect(defaultYear(new Date(2026, 11, 31))).toBe(2026); // Dec 31
  });
});

describe("wizard reducer", () => {
  test("initial state defaults: anonymize on, browser timezone, step files", () => {
    const s = initialWizardState(new Date(2026, 5, 1), "Europe/Istanbul");
    expect(s.step).toBe("files");
    expect(s.year).toBe(2025);
    expect(s.timezone).toBe("Europe/Istanbul");
    expect(s.anonymize).toBe(true);
    expect(s.language).toBe("auto");
    expect(s.meWhatsapp).toEqual([]);
  });

  test("files step is gated until a scan detects a platform", () => {
    const s0 = initialWizardState(new Date(2026, 0, 1), "UTC");
    expect(canProceed(s0)).toBe(false);
    expect(wizardReducer(s0, { type: "NEXT" }).stepIndex).toBe(0);

    const s1 = wizardReducer(s0, { type: "SET_SCAN", scan: SCAN });
    expect(canProceed(s1)).toBe(true);
    expect(wizardReducer(s1, { type: "NEXT" }).step).toBe("year");
  });

  test("back keeps state (files, year, selections)", () => {
    let s = wizardReducer(initialWizardState(new Date(2026, 0, 1), "Europe/Istanbul"), {
      type: "SET_SCAN",
      scan: SCAN,
    });
    s = wizardReducer(s, { type: "NEXT" });
    s = wizardReducer(s, { type: "SET_YEAR", year: 2024 });
    s = wizardReducer(s, { type: "NEXT" }); // language
    s = wizardReducer(s, { type: "SET_LANGUAGE", language: "tr" });
    s = wizardReducer(s, { type: "NEXT" }); // who
    s = wizardReducer(s, { type: "TOGGLE_WHATSAPP_ME", name: "Alex" });
    expect(s.step).toBe("who");

    s = wizardReducer(s, { type: "BACK" });
    s = wizardReducer(s, { type: "BACK" });
    expect(s.step).toBe("year");
    expect(s.year).toBe(2024);
    expect(s.language).toBe("tr");
    expect(s.meWhatsapp).toEqual(["Alex"]);
    expect(s.scan).toEqual(SCAN);
  });

  test("GOTO only jumps backwards", () => {
    const s = at(2);
    expect(wizardReducer(s, { type: "GOTO", stepIndex: 3 }).stepIndex).toBe(2);
    expect(wizardReducer(s, { type: "GOTO", stepIndex: 0 }).stepIndex).toBe(0);
  });

  test("me selection toggles; reddit is single-select by replacement", () => {
    let s = at(3);
    s = wizardReducer(s, { type: "TOGGLE_WHATSAPP_ME", name: "A" });
    s = wizardReducer(s, { type: "TOGGLE_WHATSAPP_ME", name: "B" });
    s = wizardReducer(s, { type: "TOGGLE_WHATSAPP_ME", name: "A" });
    expect(s.meWhatsapp).toEqual(["B"]);
    s = wizardReducer(s, { type: "SET_REDDIT_ME", name: "u/one" });
    s = wizardReducer(s, { type: "SET_REDDIT_ME", name: "u/two" });
    expect(s.meReddit).toBe("u/two");
  });

  test("skip-me clears selections and the built config carries empty me", () => {
    let s = at(3);
    s = wizardReducer(s, { type: "TOGGLE_WHATSAPP_ME", name: "Alex" });
    s = wizardReducer(s, { type: "SET_REDDIT_ME", name: "u/alex" });
    s = wizardReducer(s, { type: "SKIP_ME" });
    expect(s.skipMe).toBe(true);
    expect(s.meWhatsapp).toEqual([]);
    expect(s.meReddit).toBe("");
    // Selecting again un-skips.
    s = wizardReducer(s, { type: "TOGGLE_WHATSAPP_ME", name: "Alex" });
    expect(s.skipMe).toBe(false);
    const cfg = buildConfigFromState({ ...s, skipMe: true });
    expect(cfg.me).toEqual({ whatsapp: [], instagram: [], reddit: "" });
  });

  test("buildConfigFromState maps the wizard answers", () => {
    const s = at(4, { year: 2024, timezone: "Europe/London", language: "tr", anonymize: false });
    const cfg = buildConfigFromState(s);
    expect(cfg).toEqual({
      year: 2024,
      timezone: "Europe/London",
      language: "tr",
      anonymize_contacts: false,
      me: { whatsapp: [], instagram: [], reddit: "" },
    });
  });

  test("runtime progress: ready is never downgraded by later scan progress", () => {
    let s = initialWizardState(new Date(2026, 0, 1), "UTC");
    s = wizardReducer(s, { type: "RUNTIME_PROGRESS", progress: { stage: "runtime", fraction: 0.5 } });
    expect(s.runtime).toBe("loading");
    s = wizardReducer(s, { type: "RUNTIME_READY" });
    expect(s.runtime).toBe("ready");
    s = wizardReducer(s, { type: "RUNTIME_PROGRESS", progress: { stage: "files", fraction: 1 } });
    expect(s.runtime).toBe("ready");
    expect(s.runtimeProgress).toEqual({ stage: "runtime", fraction: 1 });
  });

  test("year step validation rejects empty timezone and out-of-range years", () => {
    const base = at(1);
    expect(canProceed(wizardReducer(base, { type: "SET_TIMEZONE", timezone: "  " }))).toBe(false);
    expect(canProceed(wizardReducer(base, { type: "SET_YEAR", year: 1999 }))).toBe(false);
    expect(canProceed(base)).toBe(true);
  });

  test("year step rejects a mistyped timezone, accepts IANA names and UTC", () => {
    const base = at(1);
    expect(canProceed(wizardReducer(base, { type: "SET_TIMEZONE", timezone: "Europe/Istanbu" }))).toBe(false);
    expect(canProceed(wizardReducer(base, { type: "SET_TIMEZONE", timezone: "Europe/Istanbul" }))).toBe(true);
    expect(canProceed(wizardReducer(base, { type: "SET_TIMEZONE", timezone: "UTC" }))).toBe(true);
    expect(canProceed(wizardReducer(base, { type: "SET_TIMEZONE", timezone: "Not/AZone" }))).toBe(false);
  });

  test("SET_FILES clears the previous scan until the new scan arrives", () => {
    const withScan = at(0, { files: [new File(["x"], "a.zip")], scan: SCAN });
    expect(canProceed(withScan)).toBe(true);
    const afterFiles = wizardReducer(withScan, { type: "SET_FILES", files: [new File(["y"], "b.zip")] });
    expect(afterFiles.scan).toBeNull();
    expect(canProceed(afterFiles)).toBe(false);
    expect(wizardReducer(afterFiles, { type: "NEXT" }).stepIndex).toBe(0);
    // A scan that fails never arrives: Next stays disabled.
    expect(canProceed(afterFiles)).toBe(false);
    const rescanned = wizardReducer(afterFiles, { type: "SET_SCAN", scan: SCAN });
    expect(canProceed(rescanned)).toBe(true);
  });

  test("changing files, year or timezone invalidates cached candidates", () => {
    const withCandidates = at(3, {
      candidates: { whatsapp: ["Alex"], instagram: [], reddit: [] },
    });
    expect(wizardReducer(withCandidates, { type: "SET_FILES", files: [] }).candidates).toBeNull();
    expect(wizardReducer(withCandidates, { type: "SET_YEAR", year: 2024 }).candidates).toBeNull();
    expect(wizardReducer(withCandidates, { type: "SET_TIMEZONE", timezone: "UTC" }).candidates).toBeNull();
  });

  test("changing an answer after a completed build resets the build state", () => {
    let s = at(5, { buildState: "done", warnings: [{ text: "old warning" }], buildProgress: { stage: "done", fraction: 1 } });
    s = wizardReducer(s, { type: "SET_YEAR", year: 2024 });
    expect(s.buildState).toBe("idle");
    expect(s.warnings).toEqual([]);
    expect(s.buildProgress).toBeNull();

    const done = at(5, { buildState: "done", warnings: [{ text: "old warning" }] });
    for (const action of [
      { type: "SET_TIMEZONE", timezone: "UTC" },
      { type: "SET_LANGUAGE", language: "tr" },
      { type: "SET_ANONYMIZE", anonymize: false },
      { type: "TOGGLE_WHATSAPP_ME", name: "Alex" },
      { type: "SET_FILES", files: [] },
    ] as const) {
      expect(wizardReducer(done, action).buildState).toBe("idle");
    }
  });

  test("steam textarea edits alone do not enter the build; only SET_FILES (resetting) does", () => {
    // FilesStep turns pasted text into a File via onFiles -> SET_FILES, which
    // calls buildReset. The raw textarea text alone never reaches the engine.
    const done = at(5, { buildState: "done", warnings: [{ text: "old" }], steamText: "" });
    const edited = wizardReducer(done, { type: "SET_STEAM_TEXT", text: "pasted purchases" });
    expect(edited.steamText).toBe("pasted purchases");
    expect(edited.buildState).toBe("done");
    const withFile = wizardReducer(edited, { type: "SET_FILES", files: [new File(["pasted purchases"], "steam-purchase-history.txt")] });
    expect(withFile.buildState).toBe("idle");
  });

  test("buildSignature covers build config answers and the file set", () => {
    const base = at(5, { files: [new File(["x"], "a.zip")] });
    const sig = buildSignature(base);
    expect(buildSignature({ ...base })).toBe(sig);
    expect(buildSignature({ ...base, year: 2024 })).not.toBe(sig);
    expect(buildSignature({ ...base, meReddit: "u/other" })).not.toBe(sig);
    expect(buildSignature({ ...base, anonymize: false })).not.toBe(sig);
    expect(buildSignature({ ...base, files: [new File(["y"], "b.zip")] })).not.toBe(sig);
    expect(buildSignature({ ...base, files: [...base.files, new File(["z"], "c.zip")] })).not.toBe(sig);
  });

  test("BUILD_STALE resets a finished-while-answers-changed build to idle with a notice", () => {
    const building = at(5, { buildState: "building", buildProgress: { stage: "overall", fraction: 0.5 } });
    const stale = wizardReducer(building, { type: "BUILD_STALE" });
    expect(stale.buildState).toBe("idle");
    expect(stale.buildStale).toBe(true);
    expect(stale.buildProgress).toBeNull();
    expect(stale.warnings).toEqual([]);
    // A fresh build attempt clears the notice.
    expect(wizardReducer(stale, { type: "BUILD_RESET" }).buildStale).toBe(false);
    const done = wizardReducer(stale, { type: "BUILD_DONE", warnings: [] });
    expect(done.buildState).toBe("done");
    expect(done.buildStale).toBe(false);
  });

  test("changing an answer does not disturb an in-progress build", () => {
    const building = at(5, { buildState: "building", buildProgress: { stage: "overall", fraction: 0.5 } });
    const next = wizardReducer(building, { type: "SET_YEAR", year: 2024 });
    expect(next.buildState).toBe("building");
    expect(next.buildProgress).toEqual({ stage: "overall", fraction: 0.5 });
  });
});
