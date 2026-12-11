import { useState, type ReactNode } from "react";
import type { Platform } from "../engine/types";
import { useI18n, fill } from "../i18n/index";
import type { WizardAction, WizardState } from "./reducer";

/**
 * Selectable names for a picker: fetched candidates plus any selected
 * custom names, so a hand-typed identity stays visible as a pressed
 * button and can be deselected by clicking it again.
 */
/* oxlint-disable-next-line react/only-export-components -- pure helper also unit-tested directly */
export function candidateOptions(candidates: string[], selected: string[]): string[] {
  return [...candidates, ...selected.filter((n) => !candidates.includes(n))];
}

function MePicker({
  label,
  candidates,
  selected,
  single,
  onToggle,
  onAddCustom,
}: {
  label: string;
  candidates: string[];
  selected: string[];
  single: boolean;
  onToggle: (name: string) => void;
  onAddCustom: (name: string) => void;
}) {
  const { t } = useI18n();
  const [custom, setCustom] = useState("");
  const options = candidateOptions(candidates, selected);
  const add = () => {
    const name = custom.trim();
    if (!name) return;
    onAddCustom(name);
    setCustom("");
  };
  return (
    <div className="rounded-2xl border border-border bg-background/40 p-4" role="group" aria-label={label}>
      <p className="mb-3 font-semibold">
        {label}{" "}
        <span className="text-sm font-normal text-muted-foreground">({fill(t.whoSelected, { n: selected.length })})</span>
      </p>
      {options.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t.whoEmpty}</p>
      ) : (
        <div className="flex flex-wrap gap-2">
          {options.map((name) => {
            const on = selected.includes(name);
            return (
              <button
                key={name}
                type="button"
                aria-pressed={on}
                onClick={() => onToggle(name)}
                className={`rounded-full px-4 py-2 text-sm font-semibold transition-colors ${
                  on ? "bg-primary text-primary-foreground" : "bg-muted hover:bg-secondary"
                }`}
              >
                {name}
              </button>
            );
          })}
        </div>
      )}
      <div className="mt-3 flex gap-2">
        <input
          value={custom}
          onChange={(e) => setCustom(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && add()}
          placeholder={t.whoCustomPlaceholder}
          aria-label={label}
          className="min-w-0 flex-1 rounded-full border border-input bg-background px-4 py-2 text-sm placeholder:text-muted-foreground/60"
        />
        <button type="button" onClick={add} disabled={!custom.trim()} className="rounded-full bg-muted px-4 py-2 text-sm font-semibold hover:bg-secondary disabled:opacity-40">
          {t.whoAdd}
        </button>
      </div>
      {single === false && selected.length > 0 && (
        <ul className="mt-2 flex flex-wrap gap-1.5">
          {selected.map((name) => (
            <li key={name} className="rounded-full bg-primary/15 px-2.5 py-0.5 text-xs font-semibold text-primary">
              {name}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function WhoStep({
  state,
  dispatch,
  loading,
  error,
  onRetry,
}: {
  state: WizardState;
  dispatch: React.Dispatch<WizardAction>;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
}) {
  const { t } = useI18n();
  const present = (p: Platform) => state.scan?.platforms[p].status !== "missing";
  const c = state.candidates;

  const hasSelection =
    state.meWhatsapp.length > 0 || state.meInstagram.length > 0 || state.meReddit !== "" || state.meGithub.length > 0;

  let body: ReactNode;
  if (loading && !c) {
    body = <p className="text-muted-foreground">{t.whoLoading}</p>;
  } else if (error && !c) {
    body = (
      <p role="alert" className="flex flex-wrap items-center gap-3 rounded-2xl bg-red-500/15 p-4 text-sm text-red-200">
        {t.whoError} {error}
        <button type="button" onClick={onRetry} className="rounded-full bg-muted px-3 py-1 text-foreground hover:bg-secondary">
          {t.retry}
        </button>
      </p>
    );
  } else {
    body = (
      <div className="flex flex-col gap-4">
        {present("whatsapp") && (
          <MePicker
            label={t.whoWhatsApp}
            candidates={c?.whatsapp ?? []}
            selected={state.meWhatsapp}
            single={false}
            onToggle={(n) => dispatch({ type: "TOGGLE_WHATSAPP_ME", name: n })}
            onAddCustom={(n) => dispatch({ type: "TOGGLE_WHATSAPP_ME", name: n })}
          />
        )}
        {present("instagram") && (
          <MePicker
            label={t.whoInstagram}
            candidates={c?.instagram ?? []}
            selected={state.meInstagram}
            single={false}
            onToggle={(n) => dispatch({ type: "TOGGLE_INSTAGRAM_ME", name: n })}
            onAddCustom={(n) => dispatch({ type: "TOGGLE_INSTAGRAM_ME", name: n })}
          />
        )}
        {present("reddit") && (
          <MePicker
            label={t.whoReddit}
            candidates={c?.reddit ?? []}
            selected={state.meReddit ? [state.meReddit] : []}
            single
            onToggle={(n) => dispatch({ type: "SET_REDDIT_ME", name: state.meReddit === n ? "" : n })}
            onAddCustom={(n) => dispatch({ type: "SET_REDDIT_ME", name: n })}
          />
        )}
        {present("github") && (
          <>
            <MePicker
              label={t.whoGithub}
              candidates={c?.github ?? []}
              selected={state.meGithub}
              single={false}
              onToggle={(n) => dispatch({ type: "TOGGLE_GITHUB_ME", name: n })}
              onAddCustom={(n) => dispatch({ type: "TOGGLE_GITHUB_ME", name: n })}
            />
            <p className="text-sm text-muted-foreground">{t.whoGithubHint}</p>
          </>
        )}
      </div>
    );
  }

  return (
    <div className="max-w-2xl">
      <p className="max-w-[60ch] text-sm leading-relaxed text-muted-foreground">{t.whoBody}</p>
      <div className="mt-5">{body}</div>
      {(state.skipMe || !hasSelection) && (
        <p className="mt-4 max-w-[60ch] rounded-2xl bg-amber-400/10 p-4 text-sm leading-relaxed text-amber-100">
          {t.whoSkipWarning}
        </p>
      )}
      <button
        type="button"
        onClick={() => dispatch({ type: "SKIP_ME" })}
        aria-pressed={state.skipMe}
        className={`mt-4 rounded-full px-5 py-2.5 text-sm font-semibold transition-colors ${
          state.skipMe ? "bg-amber-300 text-ink" : "bg-muted hover:bg-secondary"
        }`}
      >
        {t.whoSkip}
      </button>
    </div>
  );
}
