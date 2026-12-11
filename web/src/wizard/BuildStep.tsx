import type { Progress } from "../engine/types";
import { renderBuildWarning } from "../engine/warnings";
import { useI18n } from "../i18n/index";
import type { Dictionary } from "../i18n/en";
import { Button } from "../components/ui/button";
import { Progress as ProgressBar } from "../components/ui/progress";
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
      <p className="text-sm leading-relaxed text-muted-foreground">{t.buildBody}</p>

      {state.buildState === "idle" && (
        <>
          {state.buildStale && (
            <p role="status" className="mt-4 rounded-2xl bg-amber-400/10 p-4 text-sm font-semibold text-amber-100">
              {t.buildStaleNotice}
            </p>
          )}
          <Button type="button" size="lg" onClick={onBuild} className="mt-6 shadow-md shadow-accent/25">
            {t.buildButton}
          </Button>
        </>
      )}

      {state.buildState === "building" && (
        <div className="mt-6" aria-live="polite">
          <p className="font-semibold">{stageLabel}…</p>
          <ProgressBar value={fraction * 100} className="mt-3" aria-label={t.progressLabel} />
          <p className="mt-2 text-sm tabular-nums text-muted-foreground">{Math.round(fraction * 100)}%</p>
        </div>
      )}

      {state.buildState === "error" && (
        <div role="alert" className="mt-6 rounded-2xl bg-red-500/15 p-4">
          <p className="font-semibold text-red-200">{t.buildError}</p>
          {state.buildError && <p className="mt-1 text-sm text-muted-foreground">{state.buildError}</p>}
          <Button type="button" variant="outline" size="sm" onClick={onBuild} className="mt-3">
            {t.retry}
          </Button>
        </div>
      )}

      {state.buildState === "done" && (
        <div className="mt-6">
          {state.warnings.length > 0 && (
            <details className="rounded-2xl bg-amber-400/10 p-4">
              <summary className="cursor-pointer font-semibold text-amber-100">
                {t.warningsTitle} ({state.warnings.length})
              </summary>
              <ul className="mt-2 list-disc pl-5 text-sm leading-relaxed text-muted-foreground">
                {state.warnings.map((w, i) => (
                  <li key={i}>{renderBuildWarning(w, t)}</li>
                ))}
              </ul>
            </details>
          )}
          <div className="mt-5 flex flex-wrap items-center gap-3">
            <Button size="lg" asChild className="shadow-md shadow-accent/25">
              <a href="#/play">{t.watchMine}</a>
            </Button>
            <Button type="button" variant="secondary" onClick={onBuild}>
              {t.buildAgain}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
