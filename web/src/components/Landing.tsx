import { motion, useReducedMotion } from "motion/react";
import { useEffect, useState } from "react";
import { guideHref, markGuideOrigin } from "../guide/route";
import { useI18n } from "../i18n/index";
import { REPO_URL } from "../links";
import { hasBuild } from "../store/index";
import { DeleteDialog } from "./DeleteDialog";
import { LanguageSwitch } from "./LanguageSwitch";
// NOTE: ./deleteData is deliberately NOT imported statically here. It pulls
// in the engine singleton (mock -> stats zod schema) and slides/media
// (-> the remotion package), which would bloat the landing entry chunk.
// It loads on demand only when the user actually confirms a deletion.

const PLATFORM_ROWS = [
  { color: "#25d366", labelKey: "platformWhatsApp" },
  { color: "#e1306c", labelKey: "platformInstagram" },
  { color: "#ff5700", labelKey: "platformReddit" },
  { color: "#ff3b30", labelKey: "platformGoogle" },
  { color: "#5ab4f0", labelKey: "platformSteam" },
  { color: "#a78bfa", labelKey: "platformGithub" },
] as const;

export function Landing() {
  const { t } = useI18n();
  const [dataExists, setDataExists] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    let live = true;
    hasBuild()
      .then((v) => live && setDataExists(v))
      .catch(() => live && setDataExists(false));
    return () => {
      live = false;
    };
  }, []);

  const fade = (delay: number) =>
    reduceMotion
      ? {}
      : {
          initial: { opacity: 0, y: 16 },
          animate: { opacity: 1, y: 0 },
          transition: { duration: 0.5, delay, ease: [0.16, 1, 0.3, 1] as const },
        };

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-5xl flex-col px-5 py-6 sm:px-8">
      <motion.header {...fade(0)} className="flex items-center justify-between gap-3">
        <p className="text-lg font-extrabold tracking-[-0.02em]">{t.brand}</p>
        <LanguageSwitch />
      </motion.header>

      <motion.section {...fade(0.08)} className="mt-14 max-w-3xl sm:mt-20">
        <p className="text-sm font-semibold tracking-wide text-accent uppercase">{t.brandTagline}</p>
        <h1 className="mt-3 text-5xl leading-[0.98] font-extrabold tracking-[-0.03em] sm:text-7xl">{t.landingHeroTitle}</h1>
        <p className="mt-5 max-w-[58ch] text-lg leading-relaxed text-paper-dim">{t.landingHeroBody}</p>
        <div className="mt-8 flex flex-wrap gap-3">
          <a
            href="#/create"
            className="rounded-full bg-accent px-7 py-3.5 text-base font-semibold text-ink transition-transform hover:scale-[1.03] active:scale-[0.98]"
          >
            {t.createCta}
          </a>
          <a href="#/demo" className="rounded-full bg-paper/10 px-7 py-3.5 text-base font-semibold transition-colors hover:bg-paper/20">
            {t.demoCta}
          </a>
          {dataExists && (
            <a href="#/play" className="rounded-full bg-paper/25 px-7 py-3.5 text-base font-semibold transition-colors hover:bg-paper/35">
              {t.viewMineCta}
            </a>
          )}
        </div>
        <a
          href={guideHref()}
          onClick={() => markGuideOrigin("home")}
          className="mt-5 inline-block rounded-full border border-paper/25 px-5 py-2.5 text-sm font-semibold transition-colors hover:bg-paper/10"
        >
          {t.landingGuideCta} →
        </a>
      </motion.section>

      <motion.section {...fade(0.16)} className="mt-12 rounded-3xl border border-emerald-300/25 bg-emerald-400/10 p-6 sm:p-8" aria-label={t.privacyTitle}>
        <h2 className="text-2xl font-extrabold tracking-[-0.02em]">{t.privacyTitle}</h2>
        <p className="mt-2 max-w-[65ch] text-base leading-relaxed font-semibold">{t.privacyBody}</p>
        <p className="mt-2 max-w-[65ch] text-sm leading-relaxed text-paper-dim">{t.privacyDetail}</p>
        {dataExists && (
          <button
            type="button"
            onClick={() => setConfirming(true)}
            className="mt-4 rounded-full bg-red-500/20 px-5 py-2.5 text-sm font-semibold text-red-100 transition-colors hover:bg-red-500/35"
          >
            {t.deleteMyData}
          </button>
        )}
      </motion.section>

      <motion.section {...fade(0.24)} className="mt-12" aria-label={t.platformsTitle}>
        <h2 className="text-2xl font-extrabold tracking-[-0.02em]">{t.platformsTitle}</h2>
        <ul className="mt-4 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          {PLATFORM_ROWS.map((p) => (
            <li key={p.labelKey} className="flex items-center gap-3 rounded-2xl bg-paper/5 px-4 py-3.5 font-semibold">
              <span aria-hidden className="size-3 shrink-0 rounded-full" style={{ background: p.color }} />
              {t[p.labelKey]}
            </li>
          ))}
        </ul>
        <p className="mt-3 text-sm text-paper-dim">{t.platformsNote}</p>
      </motion.section>

      <motion.footer {...fade(0.32)} className="mt-auto flex flex-wrap gap-x-6 gap-y-2 pt-14 pb-4 text-sm font-semibold">
        <a href={guideHref()} onClick={() => markGuideOrigin("home")} className="text-accent underline underline-offset-4">
          {t.guideLink}
        </a>
        <a href={REPO_URL} target="_blank" rel="noreferrer" className="text-accent underline underline-offset-4">
          {t.repoLink}
        </a>
      </motion.footer>

      <DeleteDialog
        open={confirming}
        onClose={() => setConfirming(false)}
        onConfirm={async () => {
          const { deleteMyData } = await import("./deleteData");
          await deleteMyData();
          setDataExists(false);
        }}
      />
    </main>
  );
}
