import { Archive, Ban, Braces, Clapperboard, Film, House, ImageDown, Share2, Trash, X } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { Suspense, lazy, useEffect, useRef, useState } from "react";
import { fill, useI18n } from "../i18n/index";
import { downloadAllAsZip, renderSlidePng, saveBlob, slidePngFilename } from "../player/png";
import type { Stats } from "../stats";
import type { SlideDef } from "../slides/registry";
import { WORLDS, type World } from "../slides/world";
import { Dialog, DialogContent, DialogTitle } from "./ui/dialog";
import { shouldCloseSheetAfterAction, type SheetActionKind } from "./playerToolbarSheet";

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
  const reduceMotion = useReducedMotion();
  const [videoOpen, setVideoOpen] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [busy, setBusy] = useState<Busy | null>(null);
  const [pngError, setPngError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const btn =
    "rounded-full border border-border bg-card/85 px-3.5 py-2 text-[13px] font-semibold whitespace-nowrap text-foreground shadow-md backdrop-blur transition-colors hover:bg-card disabled:opacity-50";
  const sheetRow =
    "flex min-h-12 w-full items-center gap-3 rounded-2xl border border-border bg-background/60 px-4 py-3 text-left text-[15px] font-semibold text-foreground transition-colors hover:bg-muted disabled:opacity-50";

  /** Selecting an action closes the mobile sheet, except exports (progress/cancel stay inside). */
  const afterSheetAction = (kind: SheetActionKind) => {
    if (shouldCloseSheetAfterAction(kind)) setSheetOpen(false);
  };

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

  // The status/error pill renders in exactly one place at a time: inside the
  // sheet while it is open, otherwise above the trigger/desktop row — so
  // progress and errors stay reachable (and never duplicated for AT) in both.
  const statusNode = (statusText || pngError) && (
    <div
      role={pngError ? "alert" : "status"}
      aria-live="polite"
      className={`rounded-2xl border border-border px-3.5 py-2 text-[13px] font-semibold shadow-md backdrop-blur ${
        pngError ? "bg-red-900/85 text-red-100" : "bg-card/85 text-muted-foreground"
      }`}
    >
      {pngError ?? statusText}
    </div>
  );

  return (
    <>
      <motion.div
        initial={{ opacity: reduceMotion ? 1 : 0, y: reduceMotion ? 0 : 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: reduceMotion ? 0 : 0.35, ease: [0.16, 1, 0.3, 1] }}
        className="fixed right-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-40 flex max-w-[calc(100vw-1.5rem)] flex-col items-end gap-2"
        aria-label={t.themeLabel}
      >
        {!sheetOpen && statusNode && <div className="max-w-[min(90vw,28rem)]">{statusNode}</div>}
        {/* Desktop/tablet row (>= sm): wraps instead of clipping when narrow. */}
        <div className="hidden max-w-[calc(100vw-1.5rem)] flex-wrap items-center justify-end gap-2 sm:flex">
          {world && onWorldChange && (
            <div className="flex rounded-full border border-border bg-card/85 p-1 shadow-md backdrop-blur" role="radiogroup" aria-label={t.themeLabel}>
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
        {/* Phone (< sm): one compact trigger in the bottom safe zone; the
            full action list lives in the bottom sheet below. While an export
            runs with the sheet closed, Cancel sits next to the trigger. */}
        <div className="flex items-center gap-2 sm:hidden">
          {busy && !sheetOpen && (
            <button type="button" onClick={() => abortRef.current?.abort()} className={`${btn} min-h-11 text-red-200 hover:bg-red-900/70`}>
              {t.cancel}
            </button>
          )}
          <button
            type="button"
            onClick={() => setSheetOpen(true)}
            aria-haspopup="dialog"
            aria-expanded={sheetOpen}
            className="inline-flex min-h-11 items-center gap-2 rounded-full border border-border bg-card/85 px-4 py-2 text-[13px] font-semibold whitespace-nowrap text-foreground shadow-md backdrop-blur transition-colors hover:bg-card"
          >
            <Share2 className="size-5 shrink-0" aria-hidden />
            {t.shareExport}
          </button>
        </div>
      </motion.div>

      {/* Bottom sheet (phones): the shadcn Dialog styled as a sheet. Outside
          the animated toolbar — its transform would break fixed positioning. */}
      <Dialog open={sheetOpen} onOpenChange={setSheetOpen}>
        <DialogContent
          showCloseButton={false}
          aria-describedby={undefined}
          style={{ borderBottomLeftRadius: 0, borderBottomRightRadius: 0, borderTopLeftRadius: 24, borderTopRightRadius: 24 }}
          className="top-auto bottom-0 left-0 block max-h-[calc(100dvh-1rem)] w-full max-w-full translate-x-0 translate-y-0 gap-0 overflow-y-auto rounded-t-3xl rounded-b-none border-x-0 border-b-0 p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:max-w-full"
        >
          <motion.div
            initial={{ y: reduceMotion ? 0 : 48, opacity: reduceMotion ? 1 : 0 }}
            animate={{ y: 0, opacity: 1 }}
            transition={{ duration: reduceMotion ? 0 : 0.28, ease: [0.16, 1, 0.3, 1] }}
            className="flex flex-col gap-2.5"
          >
            <div aria-hidden className="mx-auto mb-1 h-1.5 w-10 shrink-0 rounded-full bg-muted-foreground/40" />
            <div className="flex items-center justify-between gap-3">
              <DialogTitle className="text-lg font-semibold">{t.shareExport}</DialogTitle>
              <button
                type="button"
                onClick={() => setSheetOpen(false)}
                aria-label={t.close}
                className="inline-flex size-10 shrink-0 items-center justify-center rounded-full border border-border bg-background/60 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              >
                <X className="size-5" aria-hidden />
              </button>
            </div>
            {sheetOpen && statusNode && <div className="max-w-full">{statusNode}</div>}
            {world && onWorldChange && (
              <div>
                <p id="mobile-theme-label" className="text-[12px] font-bold tracking-wide text-muted-foreground uppercase">
                  {t.themeLabel}
                </p>
                <div role="radiogroup" aria-labelledby="mobile-theme-label" className="mt-2 grid grid-cols-3 gap-1 rounded-full border border-border bg-background/60 p-1">
                  {WORLDS.map((w) => (
                    <button
                      key={w}
                      type="button"
                      role="radio"
                      aria-checked={world === w}
                      onClick={() => {
                        onWorldChange(w);
                        afterSheetAction("theme");
                      }}
                      className={`truncate rounded-full px-2 py-2 text-[13px] font-semibold transition-colors ${
                        world === w ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {WORLD_LABEL[w]}
                    </button>
                  ))}
                </div>
              </div>
            )}
            <button
              type="button"
              disabled={!currentSlide || busy !== null}
              onClick={() => {
                void runSingle();
                afterSheetAction("export");
              }}
              className={sheetRow}
            >
              <ImageDown className="size-5 shrink-0 text-muted-foreground" aria-hidden />
              {t.downloadPng}
            </button>
            <button
              type="button"
              disabled={!currentSlide || busy !== null}
              onClick={() => {
                void runSlideVideo();
                afterSheetAction("export");
              }}
              className={sheetRow}
            >
              <Film className="size-5 shrink-0 text-muted-foreground" aria-hidden />
              {t.downloadMp4}
            </button>
            <button
              type="button"
              disabled={!themeSlides.length || busy !== null}
              onClick={() => {
                void runAll();
                afterSheetAction("export");
              }}
              className={sheetRow}
            >
              <Archive className="size-5 shrink-0 text-muted-foreground" aria-hidden />
              {t.downloadAllPng}
            </button>
            {busy && (
              <button type="button" onClick={() => abortRef.current?.abort()} className={`${sheetRow} text-red-300 hover:bg-red-900/40`}>
                <Ban className="size-5 shrink-0" aria-hidden />
                {t.cancel}
              </button>
            )}
            <button
              type="button"
              disabled={busy !== null || mobile}
              title={mobile ? t.videoUnsupported : t.exportVideo}
              onClick={() => {
                afterSheetAction("navigation");
                setVideoOpen(true);
              }}
              className={sheetRow}
            >
              <Clapperboard className="size-5 shrink-0 text-muted-foreground" aria-hidden />
              {t.exportVideo}
            </button>
            <button
              type="button"
              onClick={() => {
                downloadStats(stats);
                afterSheetAction("instant");
              }}
              className={sheetRow}
            >
              <Braces className="size-5 shrink-0 text-muted-foreground" aria-hidden />
              {t.downloadStats}
            </button>
            {showDelete && onDeleteRequest && (
              <button
                type="button"
                onClick={() => {
                  afterSheetAction("instant");
                  onDeleteRequest();
                }}
                className={`${sheetRow} text-red-300 hover:bg-red-900/40`}
              >
                <Trash className="size-5 shrink-0" aria-hidden />
                {t.deleteMyData}
              </button>
            )}
            <a href="#/" onClick={() => afterSheetAction("navigation")} className={sheetRow}>
              <House className="size-5 shrink-0 text-muted-foreground" aria-hidden />
              {t.home}
            </a>
          </motion.div>
        </DialogContent>
      </Dialog>
      {/* Outside the animated toolbar: its transform would break the dialog's fixed positioning. */}
      {videoOpen && (
        <Suspense fallback={null}>
          <VideoExportDialog stats={stats} world={theme} onClose={() => setVideoOpen(false)} />
        </Suspense>
      )}
    </>
  );
}
