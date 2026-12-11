import { useMemo } from "react";
import { useI18n } from "../i18n/index";
import { isValidTimezone, type WizardAction, type WizardState } from "./reducer";

function allTimezones(fallback: string): string[] {
  try {
    const supported = (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf;
    const list = supported?.("timeZone");
    if (list && list.length > 0) return list;
  } catch {
    // Fall through to the browser's own zone.
  }
  return [fallback];
}

export function YearStep({ state, dispatch }: { state: WizardState; dispatch: React.Dispatch<WizardAction> }) {
  const { t } = useI18n();
  const timezones = useMemo(() => allTimezones(state.timezone), [state.timezone]);
  const tzInvalid = !isValidTimezone(state.timezone);

  return (
    <div className="flex max-w-xl flex-col gap-8">
      <div>
        <label htmlFor="wiz-year" className="block text-lg font-bold">
          {t.yearLabel}
        </label>
        <input
          id="wiz-year"
          type="number"
          min={2000}
          max={2100}
          value={state.year}
          onChange={(e) => dispatch({ type: "SET_YEAR", year: Number.parseInt(e.target.value || "0", 10) })}
          className="mt-2 w-40 rounded-xl border border-input bg-background/40 px-4 py-3 text-xl font-bold tabular-nums"
        />
        <p className="mt-2 max-w-[55ch] text-sm leading-relaxed text-muted-foreground">{t.yearHint}</p>
      </div>

      <div>
        <label htmlFor="wiz-tz" className="block text-lg font-bold">
          {t.timezoneLabel}
        </label>
        <input
          id="wiz-tz"
          type="text"
          list="wiz-timezones"
          value={state.timezone}
          placeholder={t.timezonePlaceholder}
          aria-invalid={tzInvalid}
          onChange={(e) => dispatch({ type: "SET_TIMEZONE", timezone: e.target.value })}
          className="mt-2 w-full max-w-md rounded-xl border border-input bg-background/40 px-4 py-3"
        />
        <datalist id="wiz-timezones">
          {timezones.map((tz) => (
            <option key={tz} value={tz} />
          ))}
        </datalist>
        <p className="mt-2 max-w-[55ch] text-sm leading-relaxed text-muted-foreground">{t.timezoneHint}</p>
        {tzInvalid && (
          <p role="alert" className="mt-1 text-sm font-semibold text-red-300">
            {t.timezoneError}
          </p>
        )}
      </div>
    </div>
  );
}
