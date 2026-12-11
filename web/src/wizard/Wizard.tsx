import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import { engine } from "../engine/index";
import { useI18n } from "../i18n/index";
import { saveBuild } from "../store/index";
import { STEP_IDS, buildConfigFromState, buildSignature, canProceed, initialWizardState, peopleStepApplicable, wizardReducer } from "./reducer";
import { mergeWizardFiles } from "./files";
import { finishBuildResult } from "./buildFinish";
import { shouldLoadCandidates, whoLookupAfterInvalidation } from "./whoLookup";
import { peopleLookupAfterInvalidation, shouldLoadPeopleCandidates } from "./peopleLookup";
import { FilesStep } from "./FilesStep";
import { YearStep } from "./YearStep";
import { LanguageStep } from "./LanguageStep";
import { WhoStep } from "./WhoStep";
import { PeopleStep } from "./PeopleStep";
import { PrivacyStep } from "./PrivacyStep";
import { BuildStep } from "./BuildStep";

const STEP_LABEL_KEYS = ["stepFiles", "stepYear", "stepLanguage", "stepWho", "stepPeople", "stepPrivacy", "stepBuild"] as const;

function errMessage(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

export function Wizard() {
  const { t } = useI18n();
  const [state, dispatch] = useReducer(wizardReducer, undefined, () => initialWizardState());
  const [scanError, setScanError] = useState<string | null>(null);
  const [whoLoading, setWhoLoading] = useState(false);
  const [whoError, setWhoError] = useState<string | null>(null);
  const [peopleLoading, setPeopleLoading] = useState(false);
  const [peopleError, setPeopleError] = useState<string | null>(null);
  const stateRef = useRef(state);
  const scanSeqRef = useRef(0);
  const candidatesSeqRef = useRef(0);
  const peopleSeqRef = useRef(0);
  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  const startRuntime = useCallback(() => {
    engine
      .init((p) => dispatch({ type: "RUNTIME_PROGRESS", progress: p }))
      .then(() => dispatch({ type: "RUNTIME_READY" }))
      .catch(() => dispatch({ type: "RUNTIME_ERROR" }));
  }, []);

  // All engine file operations (mount reset, scans, remove+rescan) run
  // through this chain so they can never overtake each other: a scan issued
  // right after a reset must not reach the worker before the reset does.
  const fileOpChainRef = useRef<Promise<void>>(Promise.resolve());
  const enqueueFileOp = useCallback((op: () => Promise<unknown>) => {
    const run = fileOpChainRef.current.then(op, op);
    fileOpChainRef.current = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }, []);

  // Engine runtime starts loading in the background as soon as the wizard opens.
  // The engine is a singleton: a FRESH wizard (e.g. back from #/play) starts
  // with an empty file list, so drop the previous session's /data + mounts
  // first — otherwise the next scan/build silently includes old exports.
  // reset() is soft (the worker keeps its loaded runtime) and is queued
  // ahead of every scan via enqueueFileOp.
  useEffect(() => {
    void enqueueFileOp(() => engine.reset()).catch(() => undefined);
    startRuntime();
  }, [startRuntime, enqueueFileOp]);

  const runScan = useCallback(
    (files: File[], opts?: { resetFirst?: boolean }) => {
      // Only the latest scan may dispatch: an older request finishing last
      // must not overwrite the scan for the current file set.
      const seq = ++scanSeqRef.current;
      setScanError(null);
      enqueueFileOp(async () => {
        if (opts?.resetFirst) await engine.reset();
        return engine.addFiles(files, (p) => {
          if (scanSeqRef.current === seq) dispatch({ type: "RUNTIME_PROGRESS", progress: p });
        });
      })
        .then((scan) => {
          if (scanSeqRef.current === seq) dispatch({ type: "SET_SCAN", scan: scan as Awaited<ReturnType<typeof engine.addFiles>> });
        })
        .catch((e: unknown) => {
          if (scanSeqRef.current === seq) setScanError(errMessage(e));
        });
    },
    [enqueueFileOp],
  );

  const addFiles = useCallback(
    (newFiles: File[]) => {
      const all = mergeWizardFiles(stateRef.current.files, newFiles);
      if (all === stateRef.current.files) return; // pure re-selection: no-op
      dispatch({ type: "SET_FILES", files: all });
      runScan(all);
    },
    [runScan],
  );

  const removeFile = useCallback(
    (index: number) => {
      const remaining = stateRef.current.files.filter((_, i) => i !== index);
      dispatch({ type: "SET_FILES", files: remaining });
      // Removing a file must rebuild the worker's /data to match: reset
      // (soft, no runtime reload) then rescan the remaining files.
      runScan(remaining, { resetFirst: true });
    },
    [runScan],
  );

  const loadCandidates = useCallback(() => {
    const s = stateRef.current;
    const seq = ++candidatesSeqRef.current;
    setWhoLoading(true);
    setWhoError(null);
    engine
      .candidates({ year: s.year, timezone: s.timezone })
      .then((candidates) => {
        if (candidatesSeqRef.current === seq) dispatch({ type: "SET_CANDIDATES", candidates });
      })
      .catch((e: unknown) => {
        if (candidatesSeqRef.current === seq) setWhoError(errMessage(e));
      })
      .finally(() => {
        if (candidatesSeqRef.current === seq) setWhoLoading(false);
      });
  }, []);

  // Files/year/timezone changes invalidate candidates (the reducer also
  // clears them); any lookup still in flight for the old inputs is dropped,
  // and its loading/error flags are reset so returning to the who step can
  // start a fresh lookup instead of waiting on a dropped one forever.
  useEffect(() => {
    candidatesSeqRef.current++;
    const cleared = whoLookupAfterInvalidation();
    /* oxlint-disable react/set-state-in-effect -- resetting flags of a lookup this very effect invalidates; the who-step effect then starts a fresh one */
    setWhoLoading(cleared.loading);
    setWhoError(cleared.error);
    /* oxlint-enable react/set-state-in-effect */
  }, [state.files, state.year, state.timezone]);

  useEffect(() => {
    // Entering the step kicks off the async lookup; its loading flag is local UI state.
    /* oxlint-disable-next-line react/set-state-in-effect -- async engine load started from an effect */
    if (shouldLoadCandidates(state.step, state.candidates, { loading: whoLoading, error: whoError })) loadCandidates();
  }, [state.step, state.candidates, whoLoading, whoError, loadCandidates]);

  const loadPeopleCandidates = useCallback(() => {
    const s = stateRef.current;
    const seq = ++peopleSeqRef.current;
    setPeopleLoading(true);
    setPeopleError(null);
    engine
      .peopleCandidates({ year: s.year, timezone: s.timezone, me: buildConfigFromState(s).me })
      .then((candidates) => {
        if (peopleSeqRef.current === seq) dispatch({ type: "SET_PEOPLE_CANDIDATES", candidates });
      })
      .catch((e: unknown) => {
        if (peopleSeqRef.current === seq) setPeopleError(errMessage(e));
      })
      .finally(() => {
        if (peopleSeqRef.current === seq) setPeopleLoading(false);
      });
  }, []);

  // Same staleness pattern as the who lookup, but people candidates also
  // depend on the picked `me` names: files/year/timezone/me changes drop
  // any lookup still in flight and reset its loading/error flags.
  useEffect(() => {
    peopleSeqRef.current++;
    const cleared = peopleLookupAfterInvalidation();
    /* oxlint-disable react/set-state-in-effect -- resetting flags of a lookup this very effect invalidates; the people-step effect then starts a fresh one */
    setPeopleLoading(cleared.loading);
    setPeopleError(cleared.error);
    /* oxlint-enable react/set-state-in-effect */
  }, [state.files, state.year, state.timezone, state.meWhatsapp, state.meInstagram, state.skipMe]);

  useEffect(() => {
    /* oxlint-disable react/set-state-in-effect -- async engine load started from an effect */
    if (shouldLoadPeopleCandidates(state.step, state.peopleCandidates, { loading: peopleLoading, error: peopleError })) {
      loadPeopleCandidates();
    }
    /* oxlint-enable react/set-state-in-effect */
  }, [state.step, state.peopleCandidates, peopleLoading, peopleError, loadPeopleCandidates]);

  const runBuild = useCallback(() => {
    const cfg = buildConfigFromState(stateRef.current);
    const signature = buildSignature(stateRef.current);
    dispatch({ type: "BUILD_RESET" });
    // The user may navigate back and change answers while this build runs;
    // a mismatched signature at completion means the result is stale for the
    // current answers, so it resets to idle (with a notice) instead of done.
    const isStale = () => buildSignature(stateRef.current) !== signature;
    engine
      .build(cfg, (p) => dispatch({ type: "BUILD_PROGRESS", progress: p }))
      .then(async (result) => {
        // Staleness is checked BEFORE saving: a build finished for answers
        // the user has since changed (e.g. anonymize flipped on mid-build)
        // must never overwrite the saved build in IndexedDB.
        const outcome = await finishBuildResult(result, {
          isStale,
          save: (r) => saveBuild({ result: r, config: cfg, savedAt: Date.now() }),
        });
        if (outcome === "stale") dispatch({ type: "BUILD_STALE" });
        else dispatch({ type: "BUILD_DONE", warnings: result.warnings });
      })
      .catch((e: unknown) => {
        if (isStale()) dispatch({ type: "BUILD_STALE" });
        else dispatch({ type: "BUILD_ERROR", message: errMessage(e) });
      });
  }, []);

  const stepBody = (() => {
    switch (state.step) {
      case "files":
        return (
          <FilesStep
            state={state}
            dispatch={dispatch}
            onFiles={addFiles}
            onRemoveFile={removeFile}
            onRetryRuntime={startRuntime}
            scanError={scanError}
            onRetryScan={() => runScan(stateRef.current.files)}
          />
        );
      case "year":
        return <YearStep state={state} dispatch={dispatch} />;
      case "language":
        return <LanguageStep state={state} dispatch={dispatch} />;
      case "who":
        return <WhoStep state={state} dispatch={dispatch} loading={whoLoading} error={whoError} onRetry={loadCandidates} />;
      case "people":
        return <PeopleStep state={state} dispatch={dispatch} loading={peopleLoading} error={peopleError} onRetry={loadPeopleCandidates} />;
      case "privacy":
        return <PrivacyStep state={state} dispatch={dispatch} />;
      case "build":
        return <BuildStep state={state} onBuild={runBuild} />;
    }
  })();

  const proceedable = canProceed(state);
  const gateHint =
    state.step === "files" && !proceedable ? t.filesNeedOne : state.step === "year" && !proceedable ? t.timezoneError : null;

  return (
    <main className="mx-auto min-h-dvh w-full max-w-3xl bg-background px-5 py-8 pb-16 text-foreground">
      <header>
        <a href="#/" className="text-sm font-semibold text-muted-foreground transition-colors hover:text-foreground">
          ← {t.brand}
        </a>
        <h1 className="font-poster mt-3 text-4xl font-black tracking-tight sm:text-5xl">{t.wizardTitle}</h1>
        <p className="mt-2 text-muted-foreground">{t.wizardSubtitle}</p>
        <ol className="mt-6 flex flex-wrap gap-2" aria-label={t.progressLabel}>
          {STEP_IDS.filter((id) => id !== "people" || peopleStepApplicable(state.scan)).map((id, visibleIndex) => {
            const i = STEP_IDS.indexOf(id);
            const current = i === state.stepIndex;
            const done = i < state.stepIndex;
            return (
              <li key={id}>
                <button
                  type="button"
                  disabled={!done}
                  aria-current={current ? "step" : undefined}
                  onClick={() => dispatch({ type: "GOTO", stepIndex: i })}
                  className={`rounded-full px-3.5 py-1.5 text-sm font-semibold shadow-xs transition-all ${
                    current
                      ? "bg-primary text-primary-foreground shadow-md shadow-accent/25"
                      : done
                        ? "bg-secondary text-foreground hover:bg-secondary/70"
                        : "border border-border bg-card text-muted-foreground"
                  }`}
                >
                  {visibleIndex + 1}. {t[STEP_LABEL_KEYS[i]]}
                </button>
              </li>
            );
          })}
        </ol>
      </header>

      <section className="mt-8 rounded-3xl border border-border bg-card/50 p-5 shadow-sm sm:p-7">{stepBody}</section>

      {state.step !== "build" && (
        <footer className="mt-8 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => dispatch({ type: "BACK" })}
            disabled={state.stepIndex === 0}
            className="rounded-full border border-border bg-card px-6 py-3 font-semibold transition-colors hover:bg-muted disabled:opacity-40"
          >
            {t.back}
          </button>
          <button
            type="button"
            onClick={() => dispatch({ type: "NEXT" })}
            disabled={!proceedable}
            className="rounded-full bg-primary px-6 py-3 font-semibold text-primary-foreground shadow-md shadow-accent/25 transition-transform enabled:hover:scale-[1.03] enabled:active:scale-[0.98] disabled:opacity-40"
          >
            {t.next}
          </button>
          {gateHint && (
            <p role="alert" className="w-full text-sm font-semibold text-amber-200">
              {gateHint}
            </p>
          )}
        </footer>
      )}
    </main>
  );
}
