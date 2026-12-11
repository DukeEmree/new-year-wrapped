/**
 * In-site "How to get your data" guide (#/guide, #/guide/<platform>).
 *
 * Native React/Tailwind step cards in the look of docs/assets/export-*.png
 * (numbered steps, platform accent, RECOMMENDED pill) so the copy translates
 * via i18n and stays crisp. Content follows docs/DATA_EXPORT.md, rewritten
 * for the website flow (drop ZIPs as-is, paste Steam text, request-first
 * timing). No external images, no external requests — only user-clicked
 * official links.
 */
import { useEffect, useState } from "react";
import {
  GUIDE_PLATFORMS,
  guideHref,
  guideSectionId,
  readGuideOrigin,
  resolveGuideOrigin,
  type GuidePlatform,
} from "../guide/route";
import type { Dictionary } from "../i18n/en";
import { useI18n } from "../i18n/index";
import { GUIDE_URL } from "../links";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";
import { PLATFORMS, platformById } from "./platforms";
import { LanguageSwitch } from "./LanguageSwitch";

type Key = keyof Dictionary;
type Step = { title: Key; body: Key; pill?: Key };
type Section = {
  id: GuidePlatform;
  color: string;
  name: Key;
  unlocks: Key;
  time: Key;
  timeDetail: Key;
  steps: Step[];
  drop: Key;
  pitfalls: [Key, Key, Key];
  officialUrl: string;
};

/** Platform colors match Landing / the wizard Files step (DESIGN.md section colors). */
const SECTIONS: Section[] = [
  {
    id: "whatsapp",
    color: "#25d366",
    name: "guideWhatsappName",
    unlocks: "guideWhatsappUnlocks",
    time: "guideWhatsappTime",
    timeDetail: "guideWhatsappTimeDetail",
    steps: [
      { title: "guideWhatsappStep1Title", body: "guideWhatsappStep1Body" },
      { title: "guideWhatsappStep2Title", body: "guideWhatsappStep2Body" },
      { title: "guideWhatsappStep3Title", body: "guideWhatsappStep3Body", pill: "guideRecommended" },
      { title: "guideWhatsappStep4Title", body: "guideWhatsappStep4Body" },
    ],
    drop: "guideWhatsappDrop",
    pitfalls: ["guideWhatsappPitfall1", "guideWhatsappPitfall2", "guideWhatsappPitfall3"],
    // No web export page exists for WhatsApp (it's in-app only) — link the official help centre.
    officialUrl: "https://faq.whatsapp.com/",
  },
  {
    id: "instagram",
    color: "#e1306c",
    name: "guideInstagramName",
    unlocks: "guideInstagramUnlocks",
    time: "guideInstagramTime",
    timeDetail: "guideInstagramTimeDetail",
    steps: [
      { title: "guideInstagramStep1Title", body: "guideInstagramStep1Body" },
      { title: "guideInstagramStep2Title", body: "guideInstagramStep2Body" },
      { title: "guideInstagramStep3Title", body: "guideInstagramStep3Body" },
      { title: "guideInstagramStep4Title", body: "guideInstagramStep4Body", pill: "guideRecommended" },
    ],
    drop: "guideInstagramDrop",
    pitfalls: ["guideInstagramPitfall1", "guideInstagramPitfall2", "guideInstagramPitfall3"],
    // Accounts Center has no stable deep link — link Instagram's official help centre.
    officialUrl: "https://accountscenter.instagram.com/info_and_permissions/dyi/",
  },
  {
    id: "reddit",
    color: "#ff5700",
    name: "guideRedditName",
    unlocks: "guideRedditUnlocks",
    time: "guideRedditTime",
    timeDetail: "guideRedditTimeDetail",
    steps: [
      { title: "guideRedditStep1Title", body: "guideRedditStep1Body" },
      { title: "guideRedditStep2Title", body: "guideRedditStep2Body" },
      { title: "guideRedditStep3Title", body: "guideRedditStep3Body" },
    ],
    drop: "guideRedditDrop",
    pitfalls: ["guideRedditPitfall1", "guideRedditPitfall2", "guideRedditPitfall3"],
    // Exact URL from docs/DATA_EXPORT.md.
    officialUrl: "https://www.reddit.com/settings/data-request",
  },
  {
    id: "google",
    color: "#ff3b30",
    name: "guideGoogleName",
    unlocks: "guideGoogleUnlocks",
    time: "guideGoogleTime",
    timeDetail: "guideGoogleTimeDetail",
    steps: [
      { title: "guideGoogleStep1Title", body: "guideGoogleStep1Body" },
      { title: "guideGoogleStep2Title", body: "guideGoogleStep2Body" },
      { title: "guideGoogleStep3Title", body: "guideGoogleStep3Body", pill: "guideRecommended" },
      { title: "guideGoogleStep4Title", body: "guideGoogleStep4Body", pill: "guideOptional" },
      { title: "guideGoogleStep5Title", body: "guideGoogleStep5Body" },
    ],
    drop: "guideGoogleDrop",
    pitfalls: ["guideGooglePitfall1", "guideGooglePitfall2", "guideGooglePitfall3"],
    // Exact URL from docs/DATA_EXPORT.md.
    officialUrl: "https://takeout.google.com",
  },
  {
    id: "steam",
    color: "#5ab4f0",
    name: "guideSteamName",
    unlocks: "guideSteamUnlocks",
    time: "guideSteamTime",
    timeDetail: "guideSteamTimeDetail",
    steps: [
      { title: "guideSteamStep1Title", body: "guideSteamStep1Body" },
      { title: "guideSteamStep2Title", body: "guideSteamStep2Body" },
      { title: "guideSteamStep3Title", body: "guideSteamStep3Body" },
      { title: "guideSteamStep4Title", body: "guideSteamStep4Body" },
    ],
    drop: "guideSteamDrop",
    pitfalls: ["guideSteamPitfall1", "guideSteamPitfall2", "guideSteamPitfall3"],
    // Steam account page (step 1 starts from the username menu next to it).
    officialUrl: "https://store.steampowered.com/account/history/",
  },
  {
    id: "github",
    color: "#a78bfa",
    name: "guideGithubName",
    unlocks: "guideGithubUnlocks",
    time: "guideGithubTime",
    timeDetail: "guideGithubTimeDetail",
    steps: [
      { title: "guideGithubStep1Title", body: "guideGithubStep1Body" },
      { title: "guideGithubStep2Title", body: "guideGithubStep2Body" },
      { title: "guideGithubStep3Title", body: "guideGithubStep3Body" },
      { title: "guideGithubStep4Title", body: "guideGithubStep4Body" },
    ],
    drop: "guideGithubDrop",
    pitfalls: ["guideGithubPitfall1", "guideGithubPitfall2", "guideGithubPitfall3"],
    // GitHub account settings (the export itself lives under Settings → Account).
    officialUrl: "https://github.com/settings/account",
  },
];

const SECTION_BY_ID: Record<GuidePlatform, Section> = Object.fromEntries(SECTIONS.map((s) => [s.id, s])) as Record<
  GuidePlatform,
  Section
>;

type OpenMap = Record<GuidePlatform, boolean>;

function initialOpen(deepLinked: GuidePlatform | null): OpenMap {
  // On phones (below sm) sections start collapsed except a deep-linked one;
  // desktop always shows the content (sm:block) regardless of this state.
  return Object.fromEntries(GUIDE_PLATFORMS.map((p) => [p, p === deepLinked])) as OpenMap;
}

export function Guide({
  platform,
  wizardHasState = false,
}: {
  platform: GuidePlatform | null;
  /** True while the wizard holds live in-memory state (mounted this session). */
  wizardHasState?: boolean;
}) {
  const { t } = useI18n();
  const [fromWizard] = useState(() => resolveGuideOrigin(readGuideOrigin(), wizardHasState) === "wizard");
  const [open, setOpen] = useState<OpenMap>(() => initialOpen(platform));

  // Deep link (including arriving from the wizard's per-platform links):
  // expand that section and scroll to it. The router suppresses its usual
  // scroll-to-top for guide deep links so this wins.
  useEffect(() => {
    if (!platform) return;
    /* oxlint-disable-next-line react/set-state-in-effect -- expanding the deep-linked section syncs UI state with the URL */
    setOpen((prev) => (prev[platform] ? prev : { ...prev, [platform]: true }));
    const el = document.getElementById(guideSectionId(platform));
    el?.scrollIntoView({ block: "start" });
  }, [platform]);

  const jumpTo = (p: GuidePlatform) => {
    setOpen((prev) => ({ ...prev, [p]: true }));
    document.getElementById(guideSectionId(p))?.scrollIntoView({ block: "start" });
  };

  const backHref = fromWizard ? "#/create" : "#/";
  const backLabel = fromWizard ? t.guideBackToWizard : t.guideBackHome;

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-5xl flex-col bg-background px-5 py-6 pb-16 text-foreground sm:px-8">
      <header className="flex items-center justify-between gap-3">
        <a href={backHref} className="text-sm font-semibold text-muted-foreground transition-colors hover:text-foreground">
          ← {backLabel}
        </a>
        <LanguageSwitch />
      </header>

      <div className="mt-8 max-w-3xl">
        <h1 className="font-poster text-4xl leading-[1.02] font-black tracking-tight sm:text-6xl">{t.guideTitle}</h1>
        <p className="mt-4 max-w-[62ch] text-base leading-relaxed text-muted-foreground sm:text-lg">{t.guideSubtitle}</p>
        <Button size="lg" asChild className="mt-6 shadow-lg shadow-accent/25">
          <a href="#/create">{t.guideHaveFilesCta}</a>
        </Button>
      </div>

      <section
        className="mt-8 rounded-3xl border border-amber-300/30 bg-amber-400/[0.08] p-5 shadow-sm sm:p-6"
        aria-label={t.guideRequestFirstTitle}
      >
        <h2 className="font-poster text-xl font-extrabold text-amber-200 sm:text-2xl">{t.guideRequestFirstTitle}</h2>
        <p className="mt-2 max-w-[68ch] leading-relaxed text-muted-foreground">{t.guideRequestFirstBody}</p>
        <ul className="mt-4 flex flex-wrap gap-2">
          {(["instagram", "google", "reddit", "github"] as GuidePlatform[]).map((id) => {
            const s = SECTION_BY_ID[id];
            return (
              <li key={id}>
                <a
                  href={guideHref(id)}
                  onClick={() => jumpTo(id)}
                  className="flex items-center gap-2 rounded-full border border-border bg-background/60 px-4 py-2 text-sm font-semibold transition-colors hover:bg-background"
                >
                  <span aria-hidden className="size-2.5 shrink-0 rounded-full" style={{ background: s.color }} />
                  {t[s.name]}
                  <span className="font-normal text-muted-foreground">{t[s.time]}</span>
                </a>
              </li>
            );
          })}
        </ul>
      </section>

      <nav
        aria-label={t.guideContents}
        className="sticky top-0 z-20 -mx-5 mt-8 overflow-x-auto border-b border-border/60 bg-background/90 px-5 py-3 backdrop-blur sm:-mx-8 sm:px-8"
      >
        <ul className="flex w-max gap-2 sm:w-auto sm:flex-wrap">
          {SECTIONS.map((s) => (
            <li key={s.id}>
              <a
                href={guideHref(s.id)}
                aria-current={platform === s.id ? "true" : undefined}
                onClick={() => jumpTo(s.id)}
                className={`flex items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold whitespace-nowrap transition-colors ${
                  platform === s.id ? "bg-primary text-primary-foreground shadow-sm" : "bg-muted text-muted-foreground hover:bg-secondary hover:text-foreground"
                }`}
              >
                <span aria-hidden className="size-2.5 shrink-0 rounded-full" style={{ background: s.color }} />
                {t[s.name]}
              </a>
            </li>
          ))}
        </ul>
      </nav>

      <div className="mt-6 flex flex-col gap-8">
        {SECTIONS.map((s) => {
          const isOpen = open[s.id];
          return (
            <article
              key={s.id}
              id={guideSectionId(s.id)}
              className="scroll-mt-24 rounded-3xl border border-border bg-card p-5 shadow-sm sm:p-7"
              aria-labelledby={`${guideSectionId(s.id)}-title`}
            >
              <div className="flex items-start justify-between gap-3">
                <h2 id={`${guideSectionId(s.id)}-title`} className="font-poster flex items-center gap-3 text-2xl font-extrabold sm:text-3xl">
                  <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-xl" style={{ background: `${s.color}22`, color: s.color }}>
                    <svg viewBox="0 0 24 24" className="size-5" fill="currentColor" aria-hidden="true">
                      <path d={platformById(s.id as (typeof PLATFORMS)[number]["id"]).icon.path} />
                    </svg>
                  </span>
                  {t[s.name]}
                </h2>
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() => setOpen((prev) => ({ ...prev, [s.id]: !prev[s.id] }))}
                  className="shrink-0 rounded-full bg-muted px-3.5 py-1.5 text-sm font-semibold transition-colors hover:bg-secondary sm:hidden"
                >
                  {isOpen ? t.guideHideSteps : t.guideShowSteps} {isOpen ? "▴" : "▾"}
                </button>
              </div>

              <div className={isOpen ? "" : "hidden sm:block"}>
                <div className="mt-5 grid gap-4 sm:grid-cols-2">
                  <div className="rounded-2xl border border-border bg-background/50 p-4">
                    <h3 className="text-xs font-bold tracking-wide text-muted-foreground uppercase">{t.guideWhatYouGet}</h3>
                    <p className="mt-1.5 leading-relaxed">{t[s.unlocks]}</p>
                  </div>
                  <div className="rounded-2xl border border-border bg-background/50 p-4">
                    <h3 className="text-xs font-bold tracking-wide text-muted-foreground uppercase">{t.guideHowLong}</h3>
                    <p className="mt-1.5 leading-relaxed font-semibold">{t[s.time]}</p>
                    <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{t[s.timeDetail]}</p>
                  </div>
                </div>

                <ol className="mt-4 grid gap-3 md:grid-cols-2">
                  {s.steps.map((step, i) => (
                    <li key={step.title} className="rounded-2xl border border-border bg-background/50 p-4 transition-colors hover:border-border/80 hover:bg-background/70">
                      <div className="flex items-start justify-between gap-3">
                        <h3 className="flex items-center gap-2.5 font-bold">
                          <span
                            aria-hidden
                            className="grid size-7 shrink-0 place-items-center rounded-full text-sm font-extrabold text-ink"
                            style={{ background: s.color }}
                          >
                            {i + 1}
                          </span>
                          {t[step.title]}
                        </h3>
                        {step.pill && (
                          <Badge
                            variant="outline"
                            className="shrink-0 text-[11px] font-extrabold tracking-wide"
                            style={{ background: `${s.color}33`, color: s.color, borderColor: "transparent" }}
                          >
                            {t[step.pill]}
                          </Badge>
                        )}
                      </div>
                      <p className="mt-2.5 text-sm leading-relaxed text-muted-foreground">{t[step.body]}</p>
                    </li>
                  ))}
                </ol>

                <div
                  className="mt-4 rounded-2xl border border-dashed p-4"
                  style={{ borderColor: `${s.color}88`, background: `${s.color}14` }}
                >
                  <h3 className="font-bold">{t.guideDropTitle}</h3>
                  <p className="mt-1.5 leading-relaxed">{t[s.drop]}</p>
                </div>

                <h3 className="mt-5 font-bold">{t.guidePitfallsTitle}</h3>
                <ul className="mt-2 list-disc space-y-1.5 pl-5 leading-relaxed text-muted-foreground">
                  {s.pitfalls.map((p) => (
                    <li key={p}>{t[p]}</li>
                  ))}
                </ul>

                <p className="mt-5">
                  <a
                    href={s.officialUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-semibold text-ink shadow-sm transition-transform hover:scale-[1.03] active:scale-[0.98]"
                    style={{ background: s.color }}
                  >
                    {t.guideOfficialLink} ↗
                  </a>
                </p>
              </div>
            </article>
          );
        })}
      </div>

      <footer className="mt-10 flex flex-wrap items-center gap-x-6 gap-y-3 border-t border-border pt-6 text-sm font-semibold">
        <Button asChild>
          <a href="#/create">{t.guideHaveFilesCta}</a>
        </Button>
        <a href={backHref} className="text-muted-foreground underline underline-offset-4 hover:text-foreground">
          {backLabel}
        </a>
        <a
          href={GUIDE_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="text-primary underline underline-offset-4"
        >
          {t.guideTechnicalLink}
        </a>
      </footer>
    </main>
  );
}
