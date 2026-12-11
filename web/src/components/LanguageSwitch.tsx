import { LOCALES, useI18n, type Locale } from "../i18n/index";
import { cn } from "@/lib/utils";

const LABELS: Record<Locale, string> = { en: "English", tr: "Türkçe" };

export function LanguageSwitch() {
  const { locale, setLocale, t } = useI18n();
  return (
    <div className="flex items-center gap-1 rounded-full border border-border bg-card/70 p-1 backdrop-blur" role="radiogroup" aria-label={t.languageLabel}>
      {LOCALES.map((l) => (
        <button
          key={l}
          type="button"
          role="radio"
          aria-checked={locale === l}
          onClick={() => setLocale(l)}
          className={cn(
            "rounded-full px-3 py-1 text-sm font-semibold transition-all",
            locale === l ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
          )}
        >
          {LABELS[l]}
        </button>
      ))}
    </div>
  );
}
