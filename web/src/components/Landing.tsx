import { motion, useReducedMotion } from "motion/react";
import { lazy, Suspense, useEffect, useState } from "react";
import { ArrowRight, Download, Film, FolderOpen, Lock, Play, ShieldCheck, SlidersHorizontal, Sparkles } from "lucide-react";
import { guideHref, markGuideOrigin } from "../guide/route";
import { fill, useI18n } from "../i18n/index";
import { REPO_URL } from "../links";
import { hasBuild } from "../store/index";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";
import { Card, CardContent } from "./ui/card";
import { Separator } from "./ui/separator";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "./ui/tabs";
import { PLATFORMS } from "./platforms";
import { RotatingText } from "./reactbits/RotatingText";
import { SpotlightCard } from "./reactbits/SpotlightCard";
import { DeleteDialog } from "./DeleteDialog";
import { LanguageSwitch } from "./LanguageSwitch";
// NOTE: ./deleteData is deliberately NOT imported statically here. It pulls
// in the engine singleton (mock -> stats zod schema) and slides/media
// (-> the remotion package), which would bloat the landing entry chunk.
// It loads on demand only when the user actually confirms a deletion.

// React Bits Aurora (WebGL2) — lazy so text + CTAs paint before the background.
const Aurora = lazy(() => import("./reactbits/Aurora").then((m) => ({ default: m.default })));

const THEME_SHOTS: Record<string, { id: string; file: string }[]> = {
  notifications: [
    { id: "notifications-opening", file: "notifications-opening.webp" },
    { id: "notifications-wa-people", file: "notifications-wa-people.webp" },
    { id: "notifications-ig-dms", file: "notifications-ig-dms.webp" },
  ],
  wrapped: [
    { id: "wrapped-opening", file: "wrapped-opening.webp" },
    { id: "wrapped-wa-night", file: "wrapped-wa-night.webp" },
    { id: "wrapped-gh-code", file: "wrapped-gh-code.webp" },
  ],
  passport: [
    { id: "passport-opening", file: "passport-opening.webp" },
    { id: "passport-rd-comments", file: "passport-rd-comments.webp" },
    { id: "passport-coda-summary", file: "passport-coda-summary.webp" },
  ],
};

const HOW_STEPS = [
  { icon: Download, titleKey: "howStep1Title", bodyKey: "howStep1Body" },
  { icon: FolderOpen, titleKey: "howStep2Title", bodyKey: "howStep2Body" },
  { icon: SlidersHorizontal, titleKey: "howStep3Title", bodyKey: "howStep3Body" },
  { icon: Film, titleKey: "howStep4Title", bodyKey: "howStep4Body" },
] as const;

function scrollToId(id: string, reducedMotion: boolean) {
  document.getElementById(id)?.scrollIntoView({ behavior: reducedMotion ? "auto" : "smooth", block: "start" });
}

export function Landing() {
  const { t } = useI18n();
  const [dataExists, setDataExists] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [theme, setTheme] = useState("notifications");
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
          transition: { duration: 0.55, delay, ease: [0.16, 1, 0.3, 1] as const },
        };

  // Below-fold sections render statically (no scroll-triggered hiding), so
  // content is always visible without JS animation settling first.
  const rise = {};

  const asset = (file: string) => `${import.meta.env.BASE_URL}landing/${file}`;
  const imgAlt = (shotId: string, themeLabel: string) =>
    shotId.endsWith("opening")
      ? fill(t.imageAltOpening, { platform: t.brand, theme: themeLabel })
      : fill(t.imageAltSlide, { theme: themeLabel });

  const themeLabels: Record<string, string> = {
    notifications: t.themeNotifications,
    wrapped: t.themeWrapped,
    passport: t.themePassport,
  };
  const themeBodies: Record<string, string> = {
    notifications: t.themeNotificationsBody,
    wrapped: t.themeWrappedBody,
    passport: t.themePassportBody,
  };

  return (
    <main className="relative min-h-dvh overflow-x-clip bg-background text-foreground">
      {/* Header */}
      <motion.header {...fade(0)} className="sticky top-0 z-40 border-b border-border/60 bg-background/80 backdrop-blur-md">
        <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-3 px-5 py-3 sm:px-8">
          <a href="#/" className="flex items-center gap-2.5" aria-label={t.brand}>
            <span aria-hidden className="grid size-9 place-items-center rounded-xl bg-gradient-to-br from-accent via-[#7a5cff] to-[#e1306c] text-white shadow-lg shadow-accent/25">
              <Sparkles className="size-5" />
            </span>
            <span className="font-poster text-xl font-extrabold tracking-tight">{t.brand}</span>
          </a>
          <nav className="hidden items-center gap-1 md:flex" aria-label={t.brand}>
            <Button variant="ghost" size="sm" onClick={() => scrollToId("platforms", reduceMotion ?? false)}>
              {t.navPlatforms}
            </Button>
            <Button variant="ghost" size="sm" onClick={() => scrollToId("themes", reduceMotion ?? false)}>
              {t.navThemes}
            </Button>
            <Button variant="ghost" size="sm" onClick={() => scrollToId("how", reduceMotion ?? false)}>
              {t.navHow}
            </Button>
            <Button variant="ghost" size="sm" asChild>
              <a href={guideHref()} onClick={() => markGuideOrigin("home")}>
                {t.guideLink}
              </a>
            </Button>
          </nav>
          <LanguageSwitch />
        </div>
      </motion.header>

      {/* Hero */}
      <section className="relative">
        <div aria-hidden className="site-aurora-fallback absolute inset-0 opacity-50" />
        {!reduceMotion && (
          <div aria-hidden className="absolute inset-0">
            <Suspense fallback={null}>
              <Aurora colorStops={["#4c8dff", "#7a5cff", "#e1306c"]} amplitude={0.9} blend={0.55} speed={0.7} height={0.55} glow={0.5} opacity={0.38} mouseInteraction={false} paused={reduceMotion ?? false} />
            </Suspense>
          </div>
        )}
        <div aria-hidden className="absolute inset-0 bg-gradient-to-b from-background/40 via-background/20 to-background" />
        <div className="relative mx-auto grid w-full max-w-6xl items-center gap-12 px-5 pt-14 pb-16 sm:px-8 lg:grid-cols-2 lg:pt-20 lg:pb-24">
          <motion.div {...fade(0.05)}>
            <Badge variant="outline" className="bg-card/70 backdrop-blur">
              <Sparkles aria-hidden /> {t.heroBadge}
            </Badge>
            <h1 className="font-poster mt-5 text-6xl leading-[0.95] font-black tracking-[-0.03em] text-balance sm:text-7xl xl:text-[5.5rem]">
              {t.landingHeroTitle}
            </h1>
            <p className="mt-5 text-xl leading-relaxed font-medium text-foreground/90 sm:text-2xl">
              {t.landingTurnsPrefix && <>{t.landingTurnsPrefix} </>}
              <RotatingText words={PLATFORMS.map((p) => ({ text: p.name, color: p.color }))} /> {t.landingTurnsSuffix}
            </p>
            <p className="mt-4 max-w-[58ch] text-base leading-relaxed text-muted-foreground sm:text-lg">{t.landingHeroBody}</p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Button size="lg" asChild className="shadow-lg shadow-accent/30">
                <a href="#/create">
                  {t.createCta} <ArrowRight aria-hidden />
                </a>
              </Button>
              <Button size="lg" variant="outline" asChild>
                <a href="#/demo">
                  <Play aria-hidden /> {t.demoCta}
                </a>
              </Button>
              {dataExists && (
                <Button size="lg" variant="secondary" asChild>
                  <a href="#/play">{t.viewMineCta}</a>
                </Button>
              )}
            </div>
            <div className="mt-5">
              <Button variant="outline" size="sm" asChild className="border-dashed">
                <a href={guideHref()} onClick={() => markGuideOrigin("home")}>
                  {t.landingGuideCta} →
                </a>
              </Button>
            </div>
            <ul className="mt-7 flex flex-wrap gap-2" aria-label={t.trustBrowser}>
              {[
                { icon: Lock, text: t.trustBrowser },
                { icon: ShieldCheck, text: t.trustNoUploads },
                { icon: Sparkles, text: t.trustOpenSource },
              ].map(({ icon: Icon, text }) => (
                <li key={text}>
                  <Badge variant="secondary" className="px-3 py-1.5 text-[13px]">
                    <Icon aria-hidden /> {text}
                  </Badge>
                </li>
              ))}
            </ul>
          </motion.div>

          {/* Fanned phone stack of real demo stills */}
          <motion.div {...fade(0.15)} className="relative mx-auto h-[26rem] w-full max-w-md sm:h-[30rem] lg:h-[34rem]" aria-label={t.brandTagline}>
            <div aria-hidden className="absolute top-1/2 left-1/2 size-72 -translate-x-1/2 -translate-y-1/2 rounded-full bg-accent/25 blur-3xl" />
            <img
              src={asset("wrapped-opening.webp")}
              alt={fill(t.imageAltOpening, { platform: t.brand, theme: t.themeWrapped })}
              width={270}
              height={480}
              loading="eager"
              className="absolute top-6 left-0 w-[46%] -rotate-8 rounded-[1.6rem] border border-border shadow-2xl shadow-black/60 ring-1 ring-white/10 sm:top-10"
            />
            <img
              src={asset("passport-opening.webp")}
              alt={fill(t.imageAltOpening, { platform: t.brand, theme: t.themePassport })}
              width={270}
              height={480}
              loading="eager"
              className="absolute top-6 right-0 w-[46%] rotate-8 rounded-[1.6rem] border border-border shadow-2xl shadow-black/60 ring-1 ring-white/10 sm:top-10"
            />
            <div className={reduceMotion ? "absolute inset-x-0 top-0 mx-auto w-[54%]" : "site-float absolute inset-x-0 top-0 mx-auto w-[54%]"}>
              <img
                src={asset("notifications-opening.webp")}
                alt={fill(t.imageAltOpening, { platform: t.brand, theme: t.themeNotifications })}
                width={297}
                height={528}
                loading="eager"
                fetchPriority="high"
                className="w-full rounded-[1.8rem] border border-border shadow-2xl shadow-black/70 ring-1 ring-white/15"
              />
            </div>
          </motion.div>
        </div>
      </section>

      <div className="mx-auto w-full max-w-6xl px-5 sm:px-8">
        {/* Platforms */}
        <motion.section {...rise} id="platforms" className="scroll-mt-24 py-14" aria-label={t.platformsTitle}>
          <p className="text-sm font-bold tracking-widest text-primary uppercase">{t.brandTagline}</p>
          <h2 className="font-poster mt-2 text-4xl font-extrabold tracking-tight sm:text-5xl">{t.platformsTitle}</h2>
          <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {PLATFORMS.map((p) => (
              <li key={p.id}>
                <SpotlightCard className="h-full rounded-3xl border border-border bg-card/80 p-5 transition-colors hover:border-border">
                  <span aria-hidden className="grid size-12 place-items-center rounded-2xl" style={{ background: `${p.color}1f`, color: p.color }}>
                    <svg viewBox="0 0 24 24" className="size-6" fill="currentColor" aria-hidden="true">
                      <path d={p.icon.path} />
                    </svg>
                  </span>
                  <h3 className="mt-4 text-lg font-bold">{p.name}</h3>
                  <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{t[p.labelKey]}</p>
                </SpotlightCard>
              </li>
            ))}
          </ul>
          <p className="mt-4 text-sm text-muted-foreground">{t.platformsNote}</p>
        </motion.section>

        <Separator />

        {/* Themes showcase */}
        <motion.section {...rise} id="themes" className="scroll-mt-24 py-14" aria-label={t.themesTitle}>
          <h2 className="font-poster text-4xl font-extrabold tracking-tight sm:text-5xl">{t.themesTitle}</h2>
          <p className="mt-3 max-w-[62ch] text-muted-foreground">{t.themesBody}</p>
          <Tabs value={theme} onValueChange={setTheme} className="mt-8 items-start">
            <TabsList aria-label={t.themesTitle}>
              {Object.keys(THEME_SHOTS).map((key) => (
                <TabsTrigger key={key} value={key}>
                  {themeLabels[key]}
                </TabsTrigger>
              ))}
            </TabsList>
            {Object.entries(THEME_SHOTS).map(([key, shots]) => (
              <TabsContent key={key} value={key} className="w-full">
                <p className="mb-5 max-w-[62ch] text-sm leading-relaxed text-muted-foreground">{themeBodies[key]}</p>
                <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 sm:gap-6">
                  {shots.map((shot, i) => (
                    <li key={shot.id} className={i === 2 ? "max-sm:col-span-2 max-sm:mx-auto max-sm:w-1/2" : ""}>
                      <img
                        src={asset(shot.file)}
                        alt={imgAlt(shot.id, themeLabels[key] ?? key)}
                        width={540}
                        height={960}
                        loading="lazy"
                        className="aspect-[9/16] w-full rounded-[1.4rem] border border-border object-cover shadow-xl shadow-black/40 ring-1 ring-white/10 transition-transform duration-300 hover:-translate-y-1"
                      />
                    </li>
                  ))}
                </ul>
              </TabsContent>
            ))}
          </Tabs>
        </motion.section>

        <Separator />

        {/* How it works */}
        <motion.section {...rise} id="how" className="scroll-mt-24 py-14" aria-label={t.howTitle}>
          <h2 className="font-poster text-4xl font-extrabold tracking-tight sm:text-5xl">{t.howTitle}</h2>
          <p className="mt-3 max-w-[62ch] text-muted-foreground">{t.howBody}</p>
          <ol className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {HOW_STEPS.map((step, i) => (
              <li key={step.titleKey}>
                <Card className="h-full gap-4 border-border bg-card/80 py-6">
                  <CardContent className="px-5">
                    <div className="flex items-center justify-between">
                      <span aria-hidden className="grid size-11 place-items-center rounded-2xl bg-primary/15 text-primary">
                        <step.icon className="size-5" />
                      </span>
                      <span aria-hidden className="font-poster text-2xl font-black text-muted-foreground/40">
                        {i + 1}
                      </span>
                    </div>
                    <h3 className="mt-4 font-bold">{t[step.titleKey]}</h3>
                    <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{t[step.bodyKey]}</p>
                  </CardContent>
                </Card>
              </li>
            ))}
          </ol>
        </motion.section>

        {/* Privacy */}
        <motion.section {...rise} id="privacy" className="scroll-mt-24 pb-14" aria-label={t.privacyTitle}>
          <Card className="border-emerald-400/25 bg-emerald-400/[0.07]">
            <CardContent className="px-6 py-2 sm:px-8">
              <div className="flex items-start gap-4">
                <span aria-hidden className="grid size-12 shrink-0 place-items-center rounded-2xl bg-emerald-400/15 text-emerald-300">
                  <ShieldCheck className="size-6" />
                </span>
                <div>
                  <h2 className="font-poster text-2xl font-extrabold tracking-tight sm:text-3xl">{t.privacyTitle}</h2>
                  <p className="mt-2 max-w-[65ch] leading-relaxed font-semibold">{t.privacyBody}</p>
                  <p className="mt-2 max-w-[65ch] text-sm leading-relaxed text-muted-foreground">{t.privacyDetail}</p>
                  {dataExists && (
                    <Button variant="destructive" className="mt-4 bg-red-500/20 text-red-100 hover:bg-red-500/35" onClick={() => setConfirming(true)}>
                      {t.deleteMyData}
                    </Button>
                  )}
                </div>
              </div>
            </CardContent>
          </Card>
        </motion.section>

        {/* Final CTA */}
        <motion.section {...rise} className="pb-16" aria-label={t.finalCtaTitle}>
          <div className="site-aurora-fallback relative overflow-hidden rounded-[2rem] border border-border bg-card px-6 py-12 text-center sm:px-12">
            <h2 className="font-poster mx-auto max-w-[22ch] text-4xl leading-tight font-black tracking-tight text-balance sm:text-5xl">{t.finalCtaTitle}</h2>
            <p className="mx-auto mt-3 max-w-[56ch] text-muted-foreground">{t.finalCtaBody}</p>
            <div className="mt-7 flex flex-wrap justify-center gap-3">
              <Button size="lg" asChild className="shadow-lg shadow-accent/30">
                <a href="#/create">
                  {t.createCta} <ArrowRight aria-hidden />
                </a>
              </Button>
              <Button size="lg" variant="outline" asChild>
                <a href="#/demo">
                  <Play aria-hidden /> {t.demoCta}
                </a>
              </Button>
            </div>
          </div>
        </motion.section>

        <motion.footer {...rise} className="flex flex-wrap items-center gap-x-6 gap-y-3 border-t border-border py-6 pb-10 text-sm font-semibold">
          <a href={guideHref()} onClick={() => markGuideOrigin("home")} className="text-primary underline underline-offset-4">
            {t.guideLink}
          </a>
          <a href={REPO_URL} target="_blank" rel="noreferrer" className="text-primary underline underline-offset-4">
            {t.repoLink}
          </a>
          <span className="text-muted-foreground">{t.trustBrowser}</span>
        </motion.footer>
      </div>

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
