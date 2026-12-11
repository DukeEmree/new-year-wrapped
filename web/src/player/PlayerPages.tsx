/**
 * The #/demo and #/play pages, lazy-loaded from App.tsx so the landing page
 * never downloads the StoryPlayer, the slide registry, or Remotion. Both
 * pages keep the existing `fontsReady` gate: no slide frame renders before
 * the bundled fonts are ready.
 */
import { useCallback, useEffect, useState } from "react";
import { DeleteDialog } from "../components/DeleteDialog";
import { PlayerToolbar } from "../components/PlayerToolbar";
import { deleteMyData } from "../components/deleteData";
import { fontsReady } from "../fonts";
import { useI18n } from "../i18n/index";
import { StoryPlayer } from "./StoryPlayer";
import { playableSlides } from "../slides/registry";
import { isWorld, type World } from "../slides/world";
import { loadStats, type Stats } from "../stats";
import { loadBuild } from "../store/index";
import { registerMedia } from "../slides/media";

function themeFromUrl(): World {
  const fromSearch = new URLSearchParams(window.location.search).get("theme");
  if (isWorld(fromSearch)) return fromSearch;
  const fromHash = new URLSearchParams(window.location.hash.split("?")[1] ?? "").get("theme");
  return isWorld(fromHash) ? fromHash : "notifications";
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

export function DemoPage() {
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
    <main className="grid h-dvh place-items-center bg-background p-8 text-foreground">
      <div className="max-w-[38ch]">
        {state.kind === "loading" && <p className="text-2xl font-semibold text-muted-foreground">{t.loading}</p>}
        {state.kind === "error" && (
          <>
            <p className="text-3xl font-bold">{t.demoErrorTitle}</p>
            <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{state.message}</p>
          </>
        )}
      </div>
    </main>
  );
}

export function PlayPage() {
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
    <main className="grid h-dvh place-items-center bg-background p-8 text-foreground">
      <div className="max-w-[38ch]">
        {state.kind === "loading" && <p className="text-2xl font-semibold text-muted-foreground">{t.loading}</p>}
        {state.kind === "error" && (
          <>
            <p className="text-3xl font-bold">{t.playErrorTitle}</p>
            <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{state.message}</p>
            <p className="mt-5 flex flex-wrap gap-3">
              <a href="#/" className="rounded-full border border-border bg-muted px-5 py-2.5 text-sm font-semibold hover:bg-secondary">
                {t.home}
              </a>
              <a href="#/create" className="rounded-full bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground shadow-sm hover:opacity-90">
                {t.createCta}
              </a>
            </p>
          </>
        )}
      </div>
    </main>
  );
}
