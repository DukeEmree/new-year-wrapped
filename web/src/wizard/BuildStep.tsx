import type { Progress } from "../engine/types";
import { renderBuildWarning } from "../engine/warnings";
import { useI18n } from "../i18n/index";
import type { Dictionary } from "../i18n/en";
import type { WizardState } from "./reducer";

const STAGE_KEYS: Record<Progress["stage"], keyof Dictionary> = {
  runtime: "stageRuntime",
  files: "stageFiles",
  whatsapp: "stageWhatsapp",
  instagram: "stageInstagram",
  reddit: "stageReddit",
  google: "stageGoogle",
  steam: "stageSteam",
  github: "stageGithub",
  overall: "stageOverall",
  done: "stageDone",
};

export function BuildStep({ state, onBuild }: { state: WizardState; onBuild: () => void }) {
  const { t } = useI18n();
  const fraction = state.buildProgress?.fraction ?? 0;
  const stageLabel = state.buildProgress ? t[STAGE_KEYS[state.buildProgress.stage]] : t.stageRuntime;

  return (
    <div className="max-w-xl">
      <p className="text-sm leading-relaxed text-paper-dim">{t.buildBody}</p>

      {state.buildState === "idle" && (
        <>
          {state.buildStale && (
            <p role="status" className="mt-4 rounded-2xl bg-amber-400/10 p-4 text-sm font-semibold text-amber-100">
              {t.buildStaleNotice}
            </p>
          )}
          <button
            type="button"
            onClick={onBuild}
            className="mt-6 rounded-full bg-accent px-7 py-3.5 text-base font-semibold text-ink transition-transform hover:scale-[1.03] active:scale-[0.98]"
          >
            {t.buildButton}
          </button>
        </>
      )}

      {state.buildState === "building" && (
        <div className="mt-6" aria-live="polite">
          <p className="font-semibold">{stageLabel}…</p>
          <div
            role="progressbar"
            aria-label={t.progressLabel}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(fraction * 100)}
            className="mt-3 h-2.5 overflow-hidden rounded-full bg-paper/15"
          >
            <div className="h-full bg-accent transition-[width] duration-300" style={{ width: `${Math.round(fraction * 100)}%` }} />
          </div>
          <p className="mt-2 text-sm tabular-nums text-paper-dim">{Math.round(fraction * 100)}%</p>
        </div>
      )}

      {state.buildState === "error" && (
        <div role="alert" className="mt-6 rounded-2xl bg-red-500/15 p-4">
          <p className="font-semibold text-red-200">{t.buildError}</p>
          {state.buildError && <p className="mt-1 text-sm text-paper-dim">{state.buildError}</p>}
          <button type="button" onClick={onBuild} className="mt-3 rounded-full bg-paper/10 px-5 py-2.5 text-sm font-semibold text-paper hover:bg-paper/20">
            {t.retry}
          </button>
        </div>
      )}

      {state.buildState === "done" && (
        <div className="mt-6">
          {state.warnings.length > 0 && (
            <details className="rounded-2xl bg-amber-400/10 p-4">
              <summary className="cursor-pointer font-semibold text-amber-100">
                {t.warningsTitle} ({state.warnings.length})
              </summary>
              <ul className="mt-2 list-disc pl-5 text-sm leading-relaxed text-paper-dim">
                {state.warnings.map((w, i) => (
                  <li key={i}>{renderBuildWarning(w, t)}</li>
                ))}
              </ul>
            </details>
          )}
          <div className="mt-5 flex flex-wrap items-center gap-3">
            <a
              href="#/play"
              className="rounded-full bg-accent px-7 py-3.5 text-base font-semibold text-ink transition-transform hover:scale-[1.03] active:scale-[0.98]"
            >
              {t.watchMine}
            </a>
            <button type="button" onClick={onBuild} className="rounded-full bg-paper/10 px-5 py-2.5 text-sm font-semibold hover:bg-paper/20">
              {t.buildAgain}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
