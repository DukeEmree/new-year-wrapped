/**
 * Hash router (GitHub Pages needs no server rewrites):
 *   #/       landing
 *   #/demo   synthetic demo player (public/stats.json, as before)
 *   #/create creation wizard
 *   #/play   the user's own Wrapped, loaded from IndexedDB
 *   #/guide[/<platform>]  in-site data-export guide (see guide/route.ts)
 * Player deep links keep working: ?theme= may sit in the search part
 * (?theme=wrapped#/play) or after the route (#/play?theme=wrapped).
 */
import { useCallback, useEffect, useState } from "react";
import { DeleteDialog } from "./components/DeleteDialog";
import { Guide } from "./components/Guide";
import { Landing } from "./components/Landing";
import { isGuideRoute, parseGuidePlatform } from "./guide/route";
import { PlayerToolbar } from "./components/PlayerToolbar";
import { deleteMyData } from "./components/deleteData";
import { fontsReady } from "./fonts";
import { I18nProvider, useI18n } from "./i18n/index";
import { StoryPlayer } from "./player/StoryPlayer";
import { playableSlides } from "./slides/registry";
import { isWorld, type World } from "./slides/world";
import { loadStats, type Stats } from "./stats";
import { loadBuild } from "./store/index";
import { registerMedia } from "./slides/media";
import { Wizard } from "./wizard/Wizard";

type Route = "landing" | "demo" | "create" | "play" | "guide";

function routeFromHash(): Route {
  const route = window.location.hash.split("?")[0];
  if (route === "#/demo") return "demo";
  if (route === "#/create") return "create";
  if (route === "#/play") return "play";
  if (isGuideRoute(window.location.hash)) return "guide";
  return "landing";
}

function themeFromUrl(): World {
  const fromSearch = new URLSearchParams(window.location.search).get("theme");
  if (isWorld(fromSearch)) return fromSearch;
  const fromHash = new URLSearchParams(window.location.hash.split("?")[1] ?? "").get("theme");
  return isWorld(fromHash) ? fromHash : "notifications";
}

function useHashRoute(): Route {
  const [route, setRoute] = useState<Route>(() => routeFromHash());
  useEffect(() => {
    const onChange = () => {
      setRoute(routeFromHash());
      // Guide deep links scroll to their platform section themselves;
      // scrolling to the top here would fight that.
      if (!parseGuidePlatform(window.location.hash)) window.scrollTo(0, 0);
    };
    window.addEventListener("hashchange", onChange);
    return () => window.removeEventListener("hashchange", onChange);
  }, []);
  return route;
}

/**
 * StoryPlayer + non-intrusive toolbar. `world` state here is the single
 * source of truth for the current theme: it drives both the toolbar's
 * theme switch and the StoryPlayer's start/finish switcher (passed down
 * as a controlled prop), and it is mirrored to the ?theme= URL param.
 */
function PlayerWithToolbar({
  stats,
  showDelete = false,
  onDeleted,
}: {
  stats: Stats;
  showDelete?: boolean;
  onDeleted?: () => void;
}) {
  const [world, setWorld] = useState<World>(() => themeFromUrl());
  const [currentIndex, setCurrentIndex] = useState(0);
  const [confirming, setConfirming] = useState(false);
  const slides = playableSlides(stats);

  const chooseWorld = useCallback((w: World) => {
    const url = new URL(window.location.href);
    url.searchParams.set("theme", w);
    window.history.replaceState(null, "", url);
    setWorld(w);
  }, []);

  useEffect(() => {
    const onHash = () => setWorld(themeFromUrl());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  if (slides.length === 0) return null;
  return (
    <>
      <StoryPlayer stats={stats} slides={slides} world={world} onWorldChange={chooseWorld} onIndexChange={setCurrentIndex} />
      <PlayerToolbar
        stats={stats}
        showDelete={showDelete}
        onDeleteRequest={showDelete ? () => setConfirming(true) : undefined}
        world={world}
        onWorldChange={chooseWorld}
        slides={slides}
        currentIndex={currentIndex}
      />
      <DeleteDialog
        open={confirming}
        onClose={() => setConfirming(false)}
        onConfirm={async () => {
          await deleteMyData();
          onDeleted?.();
          window.location.hash = "#/";
        }}
      />
    </>
  );
}

function DemoPage() {
  const { t } = useI18n();
  const [state, setState] = useState<
    { kind: "loading" } | { kind: "error"; message: string } | { kind: "ready"; stats: Stats }
  >({ kind: "loading" });

  useEffect(() => {
    let live = true;
    Promise.all([loadStats(`${import.meta.env.BASE_URL}stats.json`), fontsReady])
      .then(([stats]) => live && setState({ kind: "ready", stats }))
      .catch((e: unknown) => live && setState({ kind: "error", message: e instanceof Error ? e.message : String(e) }));
    return () => {
      live = false;
    };
  }, []);

  if (state.kind === "ready") {
    return <PlayerWithToolbar stats={state.stats} />;
  }

  return (
    <main className="grid h-dvh place-items-center bg-ink p-8">
      <div className="max-w-[38ch]">
        {state.kind === "loading" && <p className="text-2xl font-semibold text-paper-dim">{t.loading}</p>}
        {state.kind === "error" && (
          <>
            <p className="text-3xl font-bold">{t.demoErrorTitle}</p>
            <p className="mt-3 text-sm leading-relaxed text-paper-dim">{state.message}</p>
          </>
        )}
      </div>
    </main>
  );
}

function PlayPage() {
  const { t } = useI18n();
  const [state, setState] = useState<
    { kind: "loading" } | { kind: "error"; message: string } | { kind: "ready"; stats: Stats }
  >({ kind: "loading" });

  useEffect(() => {
    let live = true;
    let revoke: (() => void) | undefined;
    Promise.all([loadBuild(), fontsReady])
      .then(([build]) => {
        if (!live) return;
        if (!build) {
          window.location.hash = "#/create";
          return;
        }
        revoke = registerMedia(build.result.media);
        setState({ kind: "ready", stats: build.result.stats });
      })
      .catch((e: unknown) =>
        live && setState({ kind: "error", message: e instanceof Error ? e.message : String(e) }),
      );
    return () => {
      live = false;
      revoke?.();
    };
  }, []);

  if (state.kind === "ready") {
    return <PlayerWithToolbar stats={state.stats} showDelete />;
  }

  return (
    <main className="grid h-dvh place-items-center bg-ink p-8">
      <div className="max-w-[38ch]">
        {state.kind === "loading" && <p className="text-2xl font-semibold text-paper-dim">{t.loading}</p>}
        {state.kind === "error" && (
          <>
            <p className="text-3xl font-bold">{t.playErrorTitle}</p>
            <p className="mt-3 text-sm leading-relaxed text-paper-dim">{state.message}</p>
            <p className="mt-5 flex flex-wrap gap-3">
              <a href="#/" className="rounded-full bg-paper/10 px-5 py-2.5 text-sm font-semibold hover:bg-paper/20">
                {t.home}
              </a>
              <a href="#/create" className="rounded-full bg-accent px-5 py-2.5 text-sm font-semibold text-ink hover:opacity-90">
                {t.createCta}
              </a>
            </p>
          </>
        )}
      </div>
    </main>
  );
}

function Router() {
  const route = useHashRoute();
  // The wizard holds uploaded files in memory only, so navigating to the
  // guide and back must not unmount it: keep it mounted (hidden) while a
  // guide detour from the wizard is on screen, then reveal the same
  // instance — files, scan and step — on "Back to the wizard".
  const [keepWizard, setKeepWizard] = useState(route === "create");
  useEffect(() => {
    /* oxlint-disable-next-line react/set-state-in-effect -- remembering whether the wizard was visited this session, for the guide detour */
    if (route === "create") setKeepWizard(true);
    else if (route !== "guide") setKeepWizard(false);
  }, [route]);

  // The wizard slot must keep the exact same element shape on #/create and
  // on a #/guide detour (only `hidden` flips), or React would remount it
  // and drop the in-memory files.
  const showWizard = route === "create" || (route === "guide" && keepWizard);
  return (
    <>
      {showWizard && (
        <div hidden={route !== "create"}>
          <Wizard />
        </div>
      )}
      {route === "demo" && <DemoPage />}
      {route === "play" && <PlayPage />}
      {route === "guide" && <Guide platform={parseGuidePlatform(window.location.hash)} wizardHasState={keepWizard} />}
      {route === "landing" && <Landing />}
    </>
  );
}

export default function App() {
  return (
    <I18nProvider>
      <Router />
    </I18nProvider>
  );
}
