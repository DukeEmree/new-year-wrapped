import { LOCALES, useI18n, type Locale } from "../i18n/index";

const LABELS: Record<Locale, string> = { en: "English", tr: "Türkçe" };

export function LanguageSwitch() {
  const { locale, setLocale, t } = useI18n();
  return (
    <div className="flex items-center gap-1 rounded-full bg-paper/10 p-1" role="radiogroup" aria-label={t.languageLabel}>
      {LOCALES.map((l) => (
        <button
          key={l}
          type="button"
          role="radio"
          aria-checked={locale === l}
          onClick={() => setLocale(l)}
          className={`rounded-full px-3 py-1 text-sm font-semibold transition-colors ${
            locale === l ? "bg-paper text-ink" : "text-paper-dim hover:text-paper"
          }`}
        >
          {LABELS[l]}
        </button>
      ))}
    </div>
  );
}
