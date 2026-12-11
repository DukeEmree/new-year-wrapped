import { useI18n } from "../i18n/index";
import type { WizardAction, WizardState } from "./reducer";

export function PrivacyStep({ state, dispatch }: { state: WizardState; dispatch: React.Dispatch<WizardAction> }) {
  const { t } = useI18n();
  return (
    <div className="max-w-xl">
      <label className="flex cursor-pointer items-start justify-between gap-4 rounded-2xl border-2 border-border bg-background/40 p-5">
        <span>
          <span className="text-lg font-bold">{t.privacyToggle}</span>
          <span className="mt-1 block text-sm leading-relaxed text-muted-foreground">{t.privacyStepBody}</span>
        </span>
        <input
          type="checkbox"
          checked={state.anonymize}
          onChange={(e) => dispatch({ type: "SET_ANONYMIZE", anonymize: e.target.checked })}
          className="mt-1 size-6 shrink-0 accent-[#4c8dff]"
          aria-label={t.privacyToggle}
        />
      </label>
    </div>
  );
}
