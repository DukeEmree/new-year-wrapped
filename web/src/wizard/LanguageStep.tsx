import { useI18n } from "../i18n/index";
import type { BuildConfig } from "../engine/types";
import type { WizardAction, WizardState } from "./reducer";

const OPTIONS: { id: BuildConfig["language"]; label: string; bodyKey: "langEnBody" | "langTrBody" | "langAutoBody" }[] = [
  { id: "en", label: "English", bodyKey: "langEnBody" },
  { id: "tr", label: "Türkçe", bodyKey: "langTrBody" },
  { id: "auto", label: "Auto", bodyKey: "langAutoBody" },
];

export function LanguageStep({ state, dispatch }: { state: WizardState; dispatch: React.Dispatch<WizardAction> }) {
  const { t } = useI18n();
  return (
    <div className="flex flex-col gap-3" role="radiogroup" aria-label={t.stepLanguage}>
      {OPTIONS.map((o) => {
        const selected = state.language === o.id;
        return (
          <button
            key={o.id}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => dispatch({ type: "SET_LANGUAGE", language: o.id })}
            className={`rounded-2xl border-2 p-5 text-left transition-colors ${
              selected ? "border-accent bg-accent/10" : "border-border bg-background/40 hover:border-primary/60"
            }`}
          >
            <span className="text-lg font-bold">{o.label}</span>
            <span className="mt-1 block text-sm leading-relaxed text-muted-foreground">{t[o.bodyKey]}</span>
          </button>
        );
      })}
    </div>
  );
}
