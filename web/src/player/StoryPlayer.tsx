/**
 * Story-style player: one Remotion Player per slide, top progress bars,
 * tap right for next, tap left for previous, hold to pause, auto-advance on end.
 * Outer shell animations use `motion`; slide internals are strictly frame-driven.
 */
import { Player, type PlayerRef } from "@remotion/player";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import { FPS, HEIGHT, WIDTH, type SlideDef } from "../slides/registry";
import { WORLDS, isWorld, type World } from "../slides/world";
import type { Stats } from "../stats";
import { HOLD_MS, barFill, step, zoneAt, type Direction } from "./nav";

type Phase = "ready" | "playing" | "finished";

const WORLD_LABEL: Record<World, string> = { notifications: "Notifications", wrapped: "Wrapped", passport: "Passport" };

/** Read ?theme= from the URL (search, or the hash route's query e.g. #/play?theme=wrapped); default to notifications */
function initialWorld(): World {
  const fromSearch = new URLSearchParams(window.location.search).get("theme");
  if (isWorld(fromSearch)) return fromSearch;
  const fromHash = new URLSearchParams(window.location.hash.split("?")[1] ?? "").get("theme");
  return isWorld(fromHash) ? fromHash : "notifications";
}

export function StoryPlayer({
  stats,
  slides: all,
  world: controlledWorld,
  onWorldChange,
  onIndexChange,
}: {
  stats: Stats;
  slides: SlideDef[];
  /** Controlled world (single source of truth lives in App/PlayerToolbar). Omit for standalone use. */
  world?: World;
  onWorldChange?: (w: World) => void;
  /** Reports the current slide index (e.g. for the toolbar's PNG download). */
  onIndexChange?: (index: number) => void;
}) {
  const playerRef = useRef<PlayerRef>(null);
  const holdTimer = useRef<number | null>(null);
  const held = useRef(false);
  const [phase, setPhase] = useState<Phase>("ready");
  const [index, setIndex] = useState(0);
  const [progress, setProgress] = useState(0);
  const [paused, setPaused] = useState(false);
  const [internalWorld, setInternalWorld] = useState<World>(initialWorld);
  const world = controlledWorld ?? internalWorld;
  const reduceMotion = useReducedMotion();
  const slides = useMemo(() => all.filter((s) => s.shows(world)), [all, world]);
  const slide = slides[Math.min(index, slides.length - 1)];

  // Keep the index valid when a theme switch shrinks the slide list, and
  // report the effective index so the outer toolbar tracks the player.
  useEffect(() => {
    /* oxlint-disable-next-line react/set-state-in-effect -- clamp the index when a theme switch shrinks the slide list */
    if (slides.length > 0 && index > slides.length - 1) setIndex(slides.length - 1);
  }, [index, slides.length]);
  const effectiveIndex = Math.min(index, Math.max(0, slides.length - 1));
  useEffect(() => {
    onIndexChange?.(effectiveIndex);
  }, [effectiveIndex, onIndexChange]);

  const go = useCallback(
    (dir: Direction) => {
      const next = step(index, slides.length, dir);
      if (next.finished) {
        playerRef.current?.pause();
        setPhase("finished");
        return;
      }
      setProgress(0);
      setPaused(false);
      if (next.index === index) playerRef.current?.seekTo(0);
      setIndex(next.index);
    },
    [index, slides.length],
  );

  // `world`/`slide.id` are part of the Player key: a theme switch remounts
  // the Player even when index, lengths and durations are unchanged, so this
  // effect must re-run to attach listeners and play() the replacement.
  useEffect(() => {
    const p = playerRef.current;
    if (!p || phase !== "playing") return;
    const onEnded = () => go("next");
    const onFrame = (e: { detail: { frame: number } }) => setProgress(e.detail.frame / (slide.durationInFrames - 1));
    p.addEventListener("ended", onEnded);
    p.addEventListener("frameupdate", onFrame);
    p.seekTo(0);
    p.play();
    return () => {
      p.removeEventListener("ended", onEnded);
      p.removeEventListener("frameupdate", onFrame);
    };
  }, [index, phase, go, slide.durationInFrames, world, slide.id]);

  const chooseWorld = (w: World) => {
    if (onWorldChange) {
      // Controlled: App owns the world (and the ?theme= URL param) so the
      // toolbar switcher and this start/finish switcher can never diverge.
      onWorldChange(w);
      return;
    }
    setInternalWorld(w);
    const url = new URL(window.location.href);
    url.searchParams.set("theme", w);
    window.history.replaceState(null, "", url);
  };

  const start = () => {
    setIndex(0);
    setProgress(0);
    setPhase("playing");
  };

  const onPointerDown = () => {
    held.current = false;
    holdTimer.current = window.setTimeout(() => {
      held.current = true;
      setPaused(true);
      playerRef.current?.pause();
    }, HOLD_MS);
  };

  const release = (e?: PointerEvent<HTMLDivElement>) => {
    if (holdTimer.current !== null) window.clearTimeout(holdTimer.current);
    holdTimer.current = null;
    if (held.current) {
      held.current = false;
      setPaused(false);
      playerRef.current?.play();
      return;
    }
    if (e) {
      const box = e.currentTarget.getBoundingClientRect();
      go(zoneAt(e.clientX - box.left, box.width));
    }
  };

  useEffect(() => {
    if (phase !== "playing") return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") go("next");
      else if (e.key === "ArrowLeft") go("prev");
      else if (e.key === " ") {
        e.preventDefault();
        const p = playerRef.current;
        if (!p) return;
        if (p.isPlaying()) {
          p.pause();
          setPaused(true);
        } else {
          p.play();
          setPaused(false);
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [phase, go]);

  const fade = reduceMotion ? { duration: 0 } : { duration: 0.45, ease: [0.16, 1, 0.3, 1] as const };

  return (
    <main className="grid h-dvh w-full place-items-center bg-ink">
      <div
        className="relative aspect-[9/16] h-full max-h-dvh max-w-full overflow-hidden select-none"
        style={{ width: "min(100vw, calc(100dvh * 9 / 16))" }}
      >
        <Player
          key={`${world}-${slide.id}`}
          ref={playerRef}
          component={slide.Component}
          inputProps={{ stats, world }}
          durationInFrames={slide.durationInFrames}
          fps={FPS}
          compositionWidth={WIDTH}
          compositionHeight={HEIGHT}
          controls={false}
          clickToPlay={false}
          spaceKeyToPlayOrPause={false}
          acknowledgeRemotionLicense
          initialFrame={phase === "ready" ? slide.durationInFrames - 1 : 0}
          style={{ width: "100%", height: "100%" }}
        />

        {phase === "playing" && (
          <>
            <div className="pointer-events-none absolute inset-x-3 top-3 flex gap-1.5" aria-hidden>
              {slides.map((s, i) => (
                <div key={s.id} className="h-[3px] flex-1 overflow-hidden rounded-full bg-paper/25">
                  <div className="h-full origin-left bg-paper" style={{ transform: `scaleX(${barFill(i, index, progress)})` }} />
                </div>
              ))}
            </div>
            <div
              className="absolute inset-0 cursor-pointer touch-none"
              role="button"
              tabIndex={0}
              aria-label={`Slide ${index + 1} of ${slides.length}. Tap right for next, left for back, hold to pause.`}
              onPointerDown={onPointerDown}
              onPointerUp={release}
              onPointerCancel={() => release()}
              onPointerLeave={() => held.current && release()}
              onContextMenu={(e) => e.preventDefault()}
            />
            <AnimatePresence>
              {paused && (
                <motion.p
                  className="pointer-events-none absolute inset-x-0 top-10 text-center text-base font-semibold text-paper-dim"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={fade}
                >
                  paused
                </motion.p>
              )}
            </AnimatePresence>
          </>
        )}

        <AnimatePresence>
          {phase !== "playing" && (
            <motion.div
              key={phase}
              className="absolute inset-0 flex flex-col items-start justify-end gap-6 bg-ink/80 p-8 pb-16 backdrop-blur-sm"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={fade}
            >
              <h1 className="text-5xl leading-[0.95] font-extrabold tracking-[-0.03em]">
                {phase === "ready" ? (
                  <>
                    {stats.year}
                    <br />
                    <span className="text-paper-dim">is wrapped.</span>
                  </>
                ) : (
                  "That's a wrap."
                )}
              </h1>
              <p className="max-w-[30ch] text-base leading-snug text-paper-dim">
                {phase === "ready"
                  ? `${slides.length} slides. Tap right for next, left for back; hold to pause.`
                  : "Watch again or try another visual theme?"}
              </p>
              <div className="flex rounded-full bg-paper/10 p-1" role="radiogroup" aria-label="Theme">
                {WORLDS.map((w) => (
                  <button
                    key={w}
                    type="button"
                    role="radio"
                    aria-checked={world === w}
                    onClick={() => chooseWorld(w)}
                    className={`rounded-full px-5 py-2 text-sm font-semibold transition-colors ${world === w ? "bg-paper text-ink" : "text-paper-dim hover:text-paper"}`}
                  >
                    {WORLD_LABEL[w]}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={start}
                className="rounded-full bg-accent px-7 py-3.5 text-base font-semibold text-ink transition-transform hover:scale-[1.03] active:scale-[0.98]"
              >
                {phase === "ready" ? "Start" : "Watch again"}
              </button>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </main>
  );
}
