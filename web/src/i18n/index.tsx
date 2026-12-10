/* oxlint-disable react/only-export-components -- provider, hook and pure helpers in one small i18n module */
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { en, type Dictionary } from "./en";
import { tr } from "./tr";

export type Locale = "en" | "tr";
export const LOCALES: Locale[] = ["en", "tr"];
export const DICTS: Record<Locale, Dictionary> = { en, tr };
export const LOCALE_STORAGE_KEY = "wrapped-locale";

/** Pure locale detection (injectable for tests): stored choice wins, then tr* browser language, else en. */
export function detectLocale(stored: string | null, navigatorLanguage: string | undefined): Locale {
  if (stored === "en" || stored === "tr") return stored;
  return navigatorLanguage?.toLowerCase().startsWith("tr") ? "tr" : "en";
}

function storedLocale(): string | null {
  try {
    return window.localStorage.getItem(LOCALE_STORAGE_KEY);
  } catch {
    return null;
  }
}

function persistLocale(locale: Locale): void {
  try {
    window.localStorage.setItem(LOCALE_STORAGE_KEY, locale);
  } catch {
    // Storage unavailable (private mode) — keep the in-memory choice only.
  }
}

type I18nCtx = { locale: Locale; setLocale: (l: Locale) => void; t: Dictionary };
const Ctx = createContext<I18nCtx>({ locale: "en", setLocale: () => {}, t: en });

export function I18nProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(() =>
    detectLocale(storedLocale(), typeof navigator !== "undefined" ? navigator.language : undefined),
  );
  // Keep <html lang> in sync from the first render on, not only after a
  // manual switch (a stored/detected "tr" must not ship lang="en").
  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);
  const setLocale = useCallback((l: Locale) => {
    persistLocale(l);
    setLocaleState(l);
    document.documentElement.lang = l;
  }, []);
  const value = useMemo<I18nCtx>(() => ({ locale, setLocale, t: DICTS[locale] }), [locale, setLocale]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useI18n(): I18nCtx {
  return useContext(Ctx);
}

/** Replace {placeholders} in a dictionary template. */
export function fill(template: string, vars: Record<string, string | number>): string {
  return Object.entries(vars).reduce((s, [k, v]) => s.replaceAll(`{${k}}`, String(v)), template);
}
