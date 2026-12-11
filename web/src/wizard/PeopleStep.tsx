import { useState, type ReactNode } from "react";
import { useI18n, fill } from "../i18n/index";
import { peopleStepApplicable, type WizardAction, type WizardState } from "./reducer";

/** Display label for an Instagram candidate thread: its title, falling back to participants, then the folder. */
/* oxlint-disable-next-line react/only-export-components -- pure helper also unit-tested directly */
export function instagramThreadLabel(thread: { folder: string; title: string; others: string[] }): string {
  return thread.title || thread.others.join(", ") || thread.folder;
}

export function PeopleStep({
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
  // undefined = nothing picked yet (fall back to the first linked contact);
  // null = explicitly deselected; a pick missing from the candidates is ignored.
  const [selectedWhatsapp, setSelectedWhatsapp] = useState<string | null | undefined>(undefined);
  const candidates = state.peopleCandidates;

  const whatsappSelected =
    selectedWhatsapp === undefined
      ? (state.peopleLinks[0]?.whatsapp ?? null)
      : selectedWhatsapp && candidates?.whatsapp.some((c) => c.name === selectedWhatsapp)
        ? selectedWhatsapp
        : null;

  let body: ReactNode;
  if (!peopleStepApplicable(state.scan)) {
    body = <p className="text-sm text-muted-foreground">{t.peopleBody}</p>;
  } else if (loading && !candidates) {
    body = <p className="text-muted-foreground">{t.peopleLoading}</p>;
  } else if (error && !candidates) {
    body = (
      <p role="alert" className="flex flex-wrap items-center gap-3 rounded-2xl bg-red-500/15 p-4 text-sm text-red-200">
        {t.peopleError} {error}
        <button type="button" onClick={onRetry} className="rounded-full bg-muted px-3 py-1 text-foreground hover:bg-secondary">
          {t.retry}
        </button>
      </p>
    );
  } else {
    const waList = candidates?.whatsapp ?? [];
    const igList = candidates?.instagram ?? [];
    body = (
      <div className="flex flex-col gap-4">
        <div className="rounded-2xl border border-border bg-background/40 p-4" role="group" aria-label={t.peopleWhatsApp}>
          <p className="mb-3 font-semibold">{t.peopleWhatsApp}</p>
          {waList.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t.peopleEmpty}</p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {waList.map((c) => {
                const on = whatsappSelected === c.name;
                return (
                  <button
                    key={c.name}
                    type="button"
                    aria-pressed={on}
                    onClick={() => setSelectedWhatsapp(on ? null : c.name)}
                    className={`rounded-full px-4 py-2 text-sm font-semibold transition-colors ${
                      on ? "bg-primary text-primary-foreground" : "bg-muted hover:bg-secondary"
                    }`}
                  >
                    {c.name}{" "}
                    <span className={on ? "text-ink/70" : "text-muted-foreground"}>· {fill(t.peopleMessages, { n: c.count })}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-border bg-background/40 p-4" role="group" aria-label={t.peopleInstagram}>
          <p className="mb-3 font-semibold">{t.peopleInstagram}</p>
          {!whatsappSelected && <p className="mb-3 text-sm text-muted-foreground">{t.peoplePickWhatsApp}</p>}
          {igList.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t.peopleEmpty}</p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {igList.map((thread) => {
                const label = instagramThreadLabel(thread);
                const on =
                  whatsappSelected !== null &&
                  state.peopleLinks.some((l) => l.whatsapp === whatsappSelected && l.folder === thread.folder);
                return (
                  <button
                    key={thread.folder}
                    type="button"
                    aria-pressed={on}
                    disabled={!whatsappSelected}
                    onClick={() =>
                      whatsappSelected &&
                      dispatch({
                        type: "TOGGLE_PEOPLE_LINK",
                        link: { whatsapp: whatsappSelected, folder: thread.folder, title: thread.title, others: thread.others },
                      })
                    }
                    className={`rounded-full px-4 py-2 text-sm font-semibold transition-colors disabled:opacity-40 ${
                      on ? "bg-primary text-primary-foreground" : "bg-muted hover:bg-secondary"
                    }`}
                  >
                    {label}
                    {thread.folder && thread.folder !== label ? <span className={on ? "text-ink/70" : "text-muted-foreground"}> ({thread.folder})</span> : null}{" "}
                    <span className={on ? "text-ink/70" : "text-muted-foreground"}>· {fill(t.peopleMessages, { n: thread.count })}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {state.peopleLinks.length > 0 && (
          <div className="rounded-2xl border border-border bg-background/40 p-4" role="group" aria-label={t.peopleLinkedTitle}>
            <p className="mb-3 font-semibold">{t.peopleLinkedTitle}</p>
            <ul className="flex flex-wrap gap-2">
              {state.peopleLinks.map((link) => {
                const igLabel = instagramThreadLabel(link);
                return (
                  <li key={`${link.whatsapp}→${link.folder}`} className="flex items-center gap-2 rounded-full bg-primary/15 py-1 pl-3 pr-1 text-sm font-semibold text-primary">
                    <span>
                      {link.whatsapp} ↔ {igLabel}
                    </span>
                    <button
                      type="button"
                      aria-label={fill(t.peopleRemoveLink, { whatsapp: link.whatsapp, instagram: igLabel })}
                      onClick={() => dispatch({ type: "REMOVE_PEOPLE_LINK", whatsapp: link.whatsapp, folder: link.folder })}
                      className="rounded-full bg-muted px-2 py-0.5 text-xs font-bold text-foreground hover:bg-secondary"
                    >
                      ×
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="max-w-2xl">
      <p className="max-w-[60ch] text-sm leading-relaxed text-muted-foreground">{t.peopleBody}</p>
      <div className="mt-5">{body}</div>
      <p className="mt-4 max-w-[60ch] text-sm leading-relaxed text-muted-foreground">{t.peoplePrivacyNote}</p>
      <button
        type="button"
        onClick={() => {
          dispatch({ type: "CLEAR_PEOPLE" });
          dispatch({ type: "NEXT" });
        }}
        className="mt-4 rounded-full bg-muted px-5 py-2.5 text-sm font-semibold transition-colors hover:bg-secondary"
      >
        {t.peopleSkip}
      </button>
    </div>
  );
}
