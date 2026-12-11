import { motion } from "motion/react";
import { Suspense, lazy, useEffect, useRef, useState } from "react";
import { fill, useI18n } from "../i18n/index";
import { downloadAllAsZip, renderSlidePng, saveBlob, slidePngFilename } from "../player/png";
import type { Stats } from "../stats";
import type { SlideDef } from "../slides/registry";
import { WORLDS, type World } from "../slides/world";

const WORLD_LABEL: Record<World, string> = { notifications: "Notifications", wrapped: "Wrapped", passport: "Passport" };

/**
 * The video-export dialog (and with it @remotion/web-renderer + the encoders)
 * loads lazily on first open, so the landing/player bundles stay lean.
 */
const VideoExportDialog = lazy(() => import("./VideoExportDialog").then((m) => ({ default: m.VideoExportDialog })));

/** Phones/tablets: video export is disabled with an explanatory tooltip (see dialog). */
function useLooksMobile(): boolean {
  const [mobile, setMobile] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(pointer: coarse)");
    const update = () => {
      const small = Math.min(window.innerWidth, window.innerHeight) < 900 && Math.max(window.innerWidth, window.innerHeight) <= 1400;
      setMobile(Boolean(mq.matches && small) || /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent));
    };
    update();
    mq.addEventListener?.("change", update);
    window.addEventListener("resize", update);
    return () => {
      mq.removeEventListener?.("change", update);
      window.removeEventListener("resize", update);
    };
  }, []);
  return mobile;
}

function downloadStats(stats: Stats): void {
  const blob = new Blob([JSON.stringify(stats, null, 2)], { type: "application/json" });
  // saveBlob revokes the object URL on a delay: revoking immediately after
  // click() can cancel the download in Firefox before it starts.
  saveBlob(blob, "stats.json");
}

function errText(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

type Busy = { kind: "single" } | { kind: "all"; done: number; total: number } | { kind: "slideVideo"; progress: number };

/**
 * Small toolbar outside the Remotion composition (safe shell, motion allowed).
 * Its theme switch stays reachable while slides play; the StoryPlayer's
 * start/finish switcher shows the same state because App owns `world` and
 * passes it down controlled — the two switchers cannot diverge.
 *
 * PNG downloads render client-side at each slide's settled frame; the
 * "current" slide is the one the StoryPlayer reports via onIndexChange.
 */
export function PlayerToolbar({
  stats,
  showDelete,
  onDeleteRequest,
  world,
  onWorldChange,
  slides,
  currentIndex = 0,
}: {
  stats: Stats;
  showDelete?: boolean;
  onDeleteRequest?: () => void;
  world?: World;
  onWorldChange?: (w: World) => void;
  /** All playable slides (any theme); filtered to the current theme here. */
  slides?: SlideDef[];
  currentIndex?: number;
}) {
  const { t } = useI18n();
  const mobile = useLooksMobile();
  const [videoOpen, setVideoOpen] = useState(false);
  const [busy, setBusy] = useState<Busy | null>(null);
  const [pngError, setPngError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const btn =
    "rounded-full border border-border bg-card/85 px-3.5 py-2 text-[13px] font-semibold whitespace-nowrap text-foreground shadow-md backdrop-blur transition-colors hover:bg-card disabled:opacity-50";

  const theme: World = world ?? "notifications";
  const themeSlides = (slides ?? []).filter((s) => s.shows(theme));
  const effectiveIndex = Math.min(currentIndex, Math.max(0, themeSlides.length - 1));
  const currentSlide = themeSlides[effectiveIndex];

  const runSingle = async () => {
    if (!currentSlide || busy) return;
    const controller = new AbortController();
    abortRef.current = controller;
    setPngError(null);
    setBusy({ kind: "single" });
    try {
      const blob = await renderSlidePng({ stats, world: theme, slide: currentSlide, signal: controller.signal });
      if (controller.signal.aborted) return;
      saveBlob(blob, slidePngFilename(theme, effectiveIndex + 1, currentSlide.id));
    } catch (err) {
      if (!controller.signal.aborted) setPngError(fill(t.pngError, { slide: currentSlide.id, error: errText(err) }));
    } finally {
      setBusy(null);
      abortRef.current = null;
    }
  };

  // Per-slide MP4: the CLI export.mjs equivalent (silent, full slide
  // duration, 1080x1920). The video module (web-renderer + encoders) is
  // dynamic-imported here on click so it stays out of the entry chunk —
  // the same lazy boundary the video dialog uses.
  const runSlideVideo = async () => {
    if (!currentSlide || busy) return;
    const controller = new AbortController();
    abortRef.current = controller;
    setPngError(null);
    setBusy({ kind: "slideVideo", progress: 0 });
    try {
      const { renderSlideVideo, slideVideoFilename } = await import("../player/video");
      const { blob, pick } = await renderSlideVideo({
        stats,
        world: theme,
        slide: currentSlide,
        signal: controller.signal,
        onProgress: (p) => setBusy({ kind: "slideVideo", progress: Math.min(1, Math.max(0, p)) }),
      });
      if (controller.signal.aborted) return;
      saveBlob(blob, slideVideoFilename(theme, effectiveIndex + 1, currentSlide.id, pick.extension));
    } catch (err) {
      if (!controller.signal.aborted) setPngError(fill(t.mp4Error, { slide: currentSlide.id, error: errText(err) }));
    } finally {
      setBusy(null);
      abortRef.current = null;
    }
  };

  const runAll = async () => {
    if (!themeSlides.length || busy) return;
    const controller = new AbortController();
    abortRef.current = controller;
    setPngError(null);
    setBusy({ kind: "all", done: 0, total: themeSlides.length });
    try {
      const { blob, failures } = await downloadAllAsZip({
        stats,
        world: theme,
        slides: themeSlides,
        signal: controller.signal,
        onProgress: (done, total) => setBusy({ kind: "all", done, total }),
      });
      if (controller.signal.aborted) return;
      saveBlob(blob, `wrapped-${theme}.zip`);
      if (failures.length) setPngError(fill(t.pngFailedSlides, { slides: failures.join(", ") }));
    } catch (err) {
      if (!controller.signal.aborted) setPngError(fill(t.pngError, { slide: themeSlides[0].id, error: errText(err) }));
    } finally {
      setBusy(null);
      abortRef.current = null;
    }
  };

  const statusText = busy
    ? busy.kind === "single"
      ? t.pngRendering
      : busy.kind === "slideVideo"
        ? fill(t.mp4Rendering, { pct: Math.round(busy.progress * 100) })
        : fill(t.pngAllProgress, { done: busy.done, total: busy.total })
    : null;

  return (
    <>
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
      className="fixed right-3 bottom-3 z-40 flex max-w-[calc(100vw-1.5rem)] flex-col items-end gap-2"
      aria-label={t.themeLabel}
    >
      {(statusText || pngError) && (
        <div
          role={pngError ? "alert" : "status"}
          aria-live="polite"
          className={`max-w-[min(90vw,28rem)] rounded-2xl border border-border px-3.5 py-2 text-[13px] font-semibold shadow-md backdrop-blur ${
            pngError ? "bg-red-900/85 text-red-100" : "bg-card/85 text-muted-foreground"
          }`}
        >
          {pngError ?? statusText}
        </div>
      )}
      <div className="flex max-w-[calc(100vw-1.5rem)] flex-wrap items-center justify-end gap-2 max-sm:flex-nowrap max-sm:overflow-x-auto">
        {world && onWorldChange && (
          <div className="hidden rounded-full border border-border bg-card/85 p-1 shadow-md backdrop-blur sm:flex" role="radiogroup" aria-label={t.themeLabel}>
            {WORLDS.map((w) => (
              <button
                key={w}
                type="button"
                role="radio"
                aria-checked={world === w}
                onClick={() => onWorldChange(w)}
                className={`rounded-full px-3 py-1.5 text-[13px] font-semibold transition-colors ${
                  world === w ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {WORLD_LABEL[w]}
              </button>
            ))}
          </div>
        )}
        <button type="button" onClick={runSingle} disabled={!currentSlide || busy !== null} className={btn}>
          {t.downloadPng}
        </button>
        <button type="button" onClick={runSlideVideo} disabled={!currentSlide || busy !== null} className={btn}>
          {t.downloadMp4}
        </button>
        <button type="button" onClick={runAll} disabled={!themeSlides.length || busy !== null} className={btn}>
          {t.downloadAllPng}
        </button>
        {busy && (
          <button type="button" onClick={() => abortRef.current?.abort()} className={`${btn} text-red-200 hover:bg-red-900/70`}>
            {t.cancel}
          </button>
        )}
        <button
          type="button"
          onClick={() => setVideoOpen(true)}
          disabled={busy !== null || mobile}
          title={mobile ? t.videoUnsupported : t.exportVideo}
          className={btn}
        >
          {t.exportVideo}
        </button>
        <button type="button" onClick={() => downloadStats(stats)} className={btn}>
          {t.downloadStats}
        </button>
        {showDelete && onDeleteRequest && (
          <button type="button" onClick={onDeleteRequest} className={`${btn} text-red-200 hover:bg-red-900/70`}>
            {t.deleteMyData}
          </button>
        )}
        <a href="#/" className={btn}>
          {t.home}
        </a>
      </div>
    </motion.div>
    {/* Outside the animated toolbar: its transform would break the dialog's fixed positioning. */}
    {videoOpen && (
      <Suspense fallback={null}>
        <VideoExportDialog stats={stats} world={theme} onClose={() => setVideoOpen(false)} />
      </Suspense>
    )}
    </>
  );
}
