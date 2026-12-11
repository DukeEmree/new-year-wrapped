/**
 * Hash router (GitHub Pages needs no server rewrites):
 *   #/       landing
 *   #/demo   synthetic demo player (public/stats.json, as before)
 *   #/create creation wizard
 *   #/play   the user's own Wrapped, loaded from IndexedDB
 *   #/guide[/<platform>]  in-site data-export guide (see guide/route.ts)
 * Player deep links keep working: ?theme= may sit in the search part
 * (?theme=wrapped#/play) or after the route (#/play?theme=wrapped).
 *
 * The player pages (StoryPlayer, slides, Remotion) and the creation wizard
 * (Pyodide engine client) are React.lazy chunks: the landing entry never
 * downloads them. Demo/Play still gate on `fontsReady` before the first
 * slide frame (inside PlayerPages.tsx).
 */
import { Suspense, lazy, useEffect, useState } from "react";
import { Guide } from "./components/Guide";
import { Landing } from "./components/Landing";
import { isGuideRoute, parseGuidePlatform } from "./guide/route";
import { I18nProvider, useI18n } from "./i18n/index";

const DemoPage = lazy(() => import("./player/PlayerPages").then((m) => ({ default: m.DemoPage })));
const PlayPage = lazy(() => import("./player/PlayerPages").then((m) => ({ default: m.PlayPage })));
const Wizard = lazy(() => import("./wizard/Wizard").then((m) => ({ default: m.Wizard })));

type Route = "landing" | "demo" | "create" | "play" | "guide";

function routeFromHash(): Route {
  const route = window.location.hash.split("?")[0];
  if (route === "#/demo") return "demo";
  if (route === "#/create") return "create";
  if (route === "#/play") return "play";
  if (isGuideRoute(window.location.hash)) return "guide";
  return "landing";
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

/** Minimal dark fallback while a lazy route chunk loads (same look as the player pages' loading state). */
function LoadingScreen() {
  const { t } = useI18n();
  return (
    <main className="grid h-dvh place-items-center bg-background p-8 text-foreground">
      <div className="flex flex-col items-center gap-4" role="status">
        <span aria-hidden className="size-10 animate-spin rounded-full border-[3px] border-muted border-t-primary motion-reduce:animate-none" />
        <p className="text-lg font-semibold text-muted-foreground">{t.loading}</p>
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
          <Suspense fallback={<LoadingScreen />}>
            <Wizard />
          </Suspense>
        </div>
      )}
      {route === "demo" && (
        <Suspense fallback={<LoadingScreen />}>
          <DemoPage />
        </Suspense>
      )}
      {route === "play" && (
        <Suspense fallback={<LoadingScreen />}>
          <PlayPage />
        </Suspense>
      )}
      {route === "guide" && <Guide platform={parseGuidePlatform(window.location.hash)} wizardHasState={keepWizard} />}
      {route === "landing" && <Landing />}
    </>
  );
}

export default function App() {
  return (
    <I18nProvider>
      <div className="site-root">
        <Router />
      </div>
    </I18nProvider>
  );
}
