import { useEffect, useMemo, useRef, useState } from "react";
import { fill, useI18n } from "../i18n/index";
import { saveBlob } from "../player/png";
import {
  SILENT_FILM_BPM,
  computeFilmPlan,
  detectVideoOutput,
  filmFilename,
  isValidFilmTiming,
  loadDefaultTrack,
  looksMobile,
  musicTrimFramesForFirstBeat,
  renderFilmVideo,
  type DefaultTrack,
  type OutputPick,
  type VideoProfileId,
} from "../player/video";
import { decodeAndAnalyzeSong, encodeTrimmedWav, type DecodedSong } from "../player/userMusic";
import type { Stats } from "../stats";
import type { World } from "../slides/world";
import { Dialog, DialogContent, DialogTitle } from "./ui/dialog";
import { Progress } from "./ui/progress";

/**
 * In-browser film export dialog (lazy chunk — the toolbar dynamic-imports
 * this component so @remotion/web-renderer never touches the landing bundle).
 * Flow: pick film type / quality / music -> Start -> progress + ETA + Cancel
 * (with a beforeunload guard) -> automatic download of the finished MP4/WebM.
 */

type MusicMode = "default" | "custom" | "none";
type Phase = "setup" | "rendering" | "done" | "error";
type Support = { status: "checking" } | { status: "ready"; pick: OutputPick } | { status: "unsupported"; mobile: boolean };

const AUDIO_ACCEPT = "audio/*,.mp3,.m4a,.wav,.ogg,.flac";

function formatClock(totalSec: number): string {
  const s = Math.max(0, Math.round(totalSec));
  const m = Math.floor(s / 60);
  return m > 0 ? `${m}m ${String(s % 60).padStart(2, "0")}s` : `${s}s`;
}

function formatDuration(totalSec: number): string {
  const s = Math.max(0, Math.round(totalSec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

function formatSize(bytes: number): string {
  return bytes >= 1024 * 1024 ? `${(bytes / (1024 * 1024)).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function errText(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

const radioLabel = "flex cursor-pointer items-center gap-2 text-sm font-medium";
const fieldLabel = "block text-[12px] font-bold tracking-wide text-muted-foreground uppercase";
const textInput =
  "mt-1 w-full rounded-xl border border-input bg-background/60 px-3 py-2 text-sm font-medium text-foreground outline-none focus:border-ring";
const pillBtn =
  "inline-flex cursor-pointer items-center rounded-full bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground shadow-sm transition-opacity hover:opacity-85 disabled:cursor-not-allowed disabled:opacity-40";
const ghostBtn =
  "rounded-full border border-border bg-muted px-4 py-2 text-sm font-semibold text-foreground transition-colors hover:bg-secondary disabled:cursor-not-allowed disabled:opacity-40";

export function VideoExportDialog({
  stats,
  world,
  onClose,
}: {
  stats: Stats;
  world: World;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const [profile, setProfile] = useState<VideoProfileId>("normal");
  const [teaser, setTeaser] = useState(false);
  const [draft, setDraft] = useState(true);
  const [musicMode, setMusicMode] = useState<MusicMode>("default");
  const [defaultTrack, setDefaultTrack] = useState<DefaultTrack | null>(null);
  const [defaultTrackError, setDefaultTrackError] = useState<string | null>(null);

  const [songFileName, setSongFileName] = useState<string | null>(null);
  const [decoded, setDecoded] = useState<DecodedSong | null>(null);
  const [bpmInput, setBpmInput] = useState("");
  const [firstBeatInput, setFirstBeatInput] = useState("");
  const [analyzing, setAnalyzing] = useState(false);
  const [songError, setSongError] = useState<string | null>(null);
  const [previewing, setPreviewing] = useState(false);

  const [support, setSupport] = useState<Support>({ status: "checking" });
  const [phase, setPhase] = useState<Phase>("setup");
  const [progress, setProgress] = useState(0);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [result, setResult] = useState<{ blob: Blob; filename: string } | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const supportTokenRef = useRef(0);
  const previewRef = useRef<{ ctx: AudioContext; nodes: Array<{ stop: () => void }>; timer: number } | null>(null);
  const objectUrlsRef = useRef<string[]>([]);

  const hasAudioIntent = musicMode !== "none";
  // The teaser intro's sfx need an audio track even with no film music.
  const needsAudioTrack = hasAudioIntent || teaser;
  const mobile = looksMobile();
  const effectiveSupport: Support = mobile ? { status: "unsupported", mobile: true } : support;

  // Load the bundled default-track metadata once on open.
  useEffect(() => {
    let live = true;
    loadDefaultTrack()
      .then((track) => live && setDefaultTrack(track))
      .catch((err: unknown) => live && setDefaultTrackError(errText(err)));
    return () => {
      live = false;
    };
  }, []);

  // Probe encodable codecs for the current quality/audio intent.
  useEffect(() => {
    if (mobile) return; // derived below without probing
    const token = ++supportTokenRef.current;
    /* oxlint-disable-next-line react/set-state-in-effect -- codec probing is an external async system; resetting to checking when quality/audio changes is intentional */
    setSupport({ status: "checking" });
    detectVideoOutput({ hasAudio: needsAudioTrack, draft })
      .then((pick) => {
        if (supportTokenRef.current !== token) return;
        setSupport(pick ? { status: "ready", pick } : { status: "unsupported", mobile: false });
      })
      .catch(() => {
        if (supportTokenRef.current === token) setSupport({ status: "unsupported", mobile: false });
      });
  }, [draft, needsAudioTrack, mobile]);

  // While rendering: warn on unload and tick the elapsed clock for the ETA.
  const rendering = phase === "rendering";
  useEffect(() => {
    if (!rendering) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    const timer = window.setInterval(() => setElapsedMs(startedAt ? Date.now() - startedAt : 0), 500);
    return () => {
      window.removeEventListener("beforeunload", warn);
      window.clearInterval(timer);
    };
  }, [rendering, startedAt]);

  // Stop preview playback and revoke session object URLs on unmount.
  useEffect(() => {
    const urls = objectUrlsRef.current;
    return () => {
      urls.forEach((u) => URL.revokeObjectURL(u));
    };
  }, []);

  const customBpm = Number.parseFloat(bpmInput);
  const customFirstBeat = Number.parseFloat(firstBeatInput);
  const customTimingValid = musicMode !== "custom" || isValidFilmTiming(customBpm, customFirstBeat);
  const effectiveBpm =
    musicMode === "none"
      ? SILENT_FILM_BPM
      : musicMode === "default"
        ? (defaultTrack?.bpm ?? SILENT_FILM_BPM)
        : customTimingValid
          ? customBpm
          : (decoded?.bpm ?? SILENT_FILM_BPM);

  const planNormal = useMemo(() => computeFilmPlan(stats, world, "normal", effectiveBpm, teaser), [stats, world, effectiveBpm, teaser]);
  const planFast = useMemo(() => computeFilmPlan(stats, world, "fast", effectiveBpm, teaser), [stats, world, effectiveBpm, teaser]);
  const plan = profile === "fast" ? planFast : planNormal;

  const stopPreview = () => {
    const preview = previewRef.current;
    if (!preview) return;
    previewRef.current = null;
    window.clearTimeout(preview.timer);
    for (const node of preview.nodes) {
      try {
        node.stop();
      } catch {
        // already stopped
      }
    }
    void preview.ctx.close().catch(() => undefined);
    setPreviewing(false);
  };

  useEffect(() => stopPreview, []); // stop any preview when the dialog unmounts

  const onSongFile = async (file: File | undefined) => {
    stopPreview();
    setDecoded(null);
    setSongError(null);
    setNotice(null);
    if (!file) {
      setSongFileName(null);
      return;
    }
    setSongFileName(file.name);
    setAnalyzing(true);
    try {
      const song = await decodeAndAnalyzeSong(file);
      setDecoded(song);
      setBpmInput(String(Math.round(song.bpm)));
      setFirstBeatInput(song.firstBeatSec.toFixed(2));
    } catch (err) {
      setSongError(fill(t.videoSongError, { error: errText(err) }));
    } finally {
      setAnalyzing(false);
    }
  };

  const togglePreview = async () => {
    if (previewing) {
      stopPreview();
      return;
    }
    if (!decoded || !isValidFilmTiming(customBpm, customFirstBeat)) return;
    stopPreview();
    const fromSec = customFirstBeat;
    const bpm = customBpm;
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const nodes: Array<{ stop: () => void }> = [];
    const source = ctx.createBufferSource();
    source.buffer = decoded.buffer as AudioBuffer;
    const gain = ctx.createGain();
    gain.gain.value = 0.9;
    source.connect(gain).connect(ctx.destination);
    source.start(0, fromSec, 10);
    nodes.push(source);
    // Click track: a short tick on every beat of the 10 s preview window so
    // the user can hear whether the cuts will land on the music.
    const period = 60 / bpm;
    for (let beatAt = fromSec; beatAt < fromSec + 10; beatAt += period) {
      const osc = ctx.createOscillator();
      osc.type = "square";
      osc.frequency.value = 1900;
      const clickGain = ctx.createGain();
      const startAt = ctx.currentTime + (beatAt - fromSec);
      clickGain.gain.setValueAtTime(0, startAt);
      clickGain.gain.linearRampToValueAtTime(0.22, startAt + 0.002);
      clickGain.gain.exponentialRampToValueAtTime(0.001, startAt + 0.04);
      osc.connect(clickGain).connect(ctx.destination);
      osc.start(startAt);
      osc.stop(startAt + 0.06);
      nodes.push(osc);
    }
    const timer = window.setTimeout(stopPreview, 10_200);
    previewRef.current = { ctx, nodes, timer };
    setPreviewing(true);
  };

  const startRender = async () => {
    if (phase === "rendering") return;
    stopPreview();
    setError(null);
    setNotice(null);
    setResult(null);

    let bpm = effectiveBpm;
    let hasAudio = hasAudioIntent;
    let musicSrc: string | undefined;
    let musicTrimFrames: number | undefined;
    const urls: string[] = [];
    try {
      if (musicMode === "custom") {
        if (!decoded) throw new Error(t.videoPickSongFirst);
        if (!Number.isFinite(customBpm) || customBpm < 40 || customBpm > 240) throw new Error(fill(t.videoSongError, { error: `BPM ${bpmInput}` }));
        const firstBeat = Number.parseFloat(firstBeatInput);
        if (!Number.isFinite(firstBeat) || firstBeat < 0) throw new Error(fill(t.videoSongError, { error: `first beat ${firstBeatInput}` }));
        bpm = customBpm;
        // Trim client-side (prep_music.py equivalent): cut from the first beat
        // and only keep as much as the film needs (+2 s tail).
        const trimmed = encodeTrimmedWav(decoded.buffer, firstBeat, computeFilmPlan(stats, world, profile, bpm, teaser).durationSec + 2);
        musicSrc = URL.createObjectURL(trimmed);
        urls.push(musicSrc);
      } else if (musicMode === "default") {
        if (!defaultTrack) throw new Error(defaultTrackError ?? t.videoPickSongFirst);
        bpm = defaultTrack.bpm;
        musicSrc = new URL(`music-default/${defaultTrack.file}`, window.location.href).href;
        // The bundled track is played from its first beat (same trim the
        // custom-song path applies by cutting the WAV): swapping in a track
        // whose firstBeat is not 0 must not break the beat sync.
        musicTrimFrames = musicTrimFramesForFirstBeat(defaultTrack.firstBeat);
      } else {
        hasAudio = false;
        bpm = SILENT_FILM_BPM;
      }
      if (effectiveSupport.status !== "ready") throw new Error(t.videoUnsupported);

      const controller = new AbortController();
      abortRef.current = controller;
      setPhase("rendering");
      setProgress(0);
      setElapsedMs(0);
      setStartedAt(Date.now());
      const { blob, pick } = await renderFilmVideo({
        stats,
        world,
        profile,
        teaser,
        draft,
        bpm,
        hasAudio,
        musicSrc,
        musicTrimFrames,
        pick: effectiveSupport.pick,
        signal: controller.signal,
        onProgress: (p) => setProgress(Math.min(1, Math.max(0, p))),
      });
      // Name the file after the container actually rendered (renderFilmVideo
      // may have re-derived the pick for audio), not the probed one.
      const filename = filmFilename(world, profile, draft, pick.extension, teaser);
      setResult({ blob, filename });
      saveBlob(blob, filename);
      setPhase("done");
    } catch (err) {
      if (abortRef.current?.signal.aborted) {
        setNotice(t.videoCancelled);
        setPhase("setup");
      } else {
        setError(errText(err));
        setPhase("error");
      }
    } finally {
      urls.forEach((u) => URL.revokeObjectURL(u));
      abortRef.current = null;
    }
  };

  const cancelRender = () => {
    stopPreview();
    abortRef.current?.abort();
  };

  const close = () => {
    if (rendering) return;
    stopPreview();
    onClose();
  };

  const etaSec = rendering && progress > 0.02 ? (elapsedMs / 1000) * ((1 - progress) / progress) : null;
  const pct = Math.round(progress * 100);
  const canStart = !rendering && effectiveSupport.status === "ready" && !analyzing && customTimingValid && (musicMode !== "custom" || (!!decoded && !songError));

  return (
    <Dialog
      open
      onOpenChange={(next) => {
        if (!next) close();
      }}
    >
      <DialogContent
        showCloseButton={false}
        aria-describedby={undefined}
        className="block max-w-lg"
        onEscapeKeyDown={(e) => {
          if (rendering) e.preventDefault();
        }}
        onPointerDownOutside={(e) => {
          if (rendering) e.preventDefault();
        }}
        onInteractOutside={(e) => {
          if (rendering) e.preventDefault();
        }}
      >
        <div className="flex items-start justify-between gap-3">
          <DialogTitle id="video-export-title" className="font-poster text-2xl font-extrabold tracking-tight">
            {t.videoDialogTitle}
          </DialogTitle>
          <button type="button" onClick={close} disabled={rendering} className={`${ghostBtn} shrink-0`} aria-label={t.close}>
            {t.close}
          </button>
        </div>

        <fieldset className="mt-5" disabled={rendering}>
          <legend className={fieldLabel}>{t.videoFilmType}</legend>
          <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1.5" role="radiogroup" aria-label={t.videoFilmType}>
            <label className={radioLabel}>
              <input className="accent-primary" type="radio" name="video-film-type" checked={profile === "normal"} onChange={() => setProfile("normal")} />
              {t.videoFilmNormal} <span className="text-muted-foreground">({formatDuration(planNormal.durationSec)})</span>
            </label>
            <label className={radioLabel}>
              <input className="accent-primary" type="radio" name="video-film-type" checked={profile === "fast"} onChange={() => setProfile("fast")} />
              {t.videoFilmFast} <span className="text-muted-foreground">({formatDuration(planFast.durationSec)})</span>
            </label>
          </div>
          <p className="mt-1 text-xs text-muted-foreground">{fill(t.videoDuration, { time: formatDuration(plan.durationSec) })}</p>
        </fieldset>

        <div className="mt-4">
          <label className={radioLabel}>
            <input className="accent-primary" type="checkbox" checked={teaser} disabled={rendering} onChange={(e) => setTeaser(e.target.checked)} />
            {t.videoTeaserIntro}
          </label>
        </div>

        <fieldset className="mt-4" disabled={rendering}>
          <legend className={fieldLabel}>{t.videoQuality}</legend>
          <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1.5" role="radiogroup" aria-label={t.videoQuality}>
            <label className={radioLabel}>
              <input className="accent-primary" type="radio" name="video-quality" checked={draft} onChange={() => setDraft(true)} />
              {t.videoDraft}
            </label>
            <label className={radioLabel}>
              <input className="accent-primary" type="radio" name="video-quality" checked={!draft} onChange={() => setDraft(false)} />
              {t.videoFull}
            </label>
          </div>
        </fieldset>

        <fieldset className="mt-4" disabled={rendering}>
          <legend className={fieldLabel}>{t.videoMusic}</legend>
          <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1.5" role="radiogroup" aria-label={t.videoMusic}>
            <label className={radioLabel}>
              <input className="accent-primary" type="radio" name="video-music" checked={musicMode === "default"} onChange={() => setMusicMode("default")} />
              {t.videoMusicDefault}
            </label>
            <label className={radioLabel}>
              <input className="accent-primary" type="radio" name="video-music" checked={musicMode === "custom"} onChange={() => setMusicMode("custom")} />
              {t.videoMusicCustom}
            </label>
            <label className={radioLabel}>
              <input className="accent-primary" type="radio" name="video-music" checked={musicMode === "none"} onChange={() => setMusicMode("none")} />
              {t.videoMusicNone}
            </label>
          </div>
        </fieldset>

        {musicMode === "custom" && (
          <div className="mt-4 rounded-2xl bg-background/50 p-4">
            <label className={pillBtn} htmlFor="video-song-input">
              {t.videoChooseSong}
            </label>
            <input
              id="video-song-input"
              type="file"
              accept={AUDIO_ACCEPT}
              className="sr-only"
              disabled={rendering}
              onChange={(e) => void onSongFile(e.target.files?.[0])}
            />
            {songFileName && <span className="ml-3 text-sm font-medium break-all">{songFileName}</span>}
            {analyzing && <p className="mt-2 text-sm text-muted-foreground">{t.videoAnalyzing}</p>}
            {songError && (
              <p role="alert" className="mt-2 text-sm font-semibold text-red-300">
                {songError}
              </p>
            )}
            {decoded && !analyzing && (
              <>
                <p className="mt-2 text-sm text-muted-foreground">
                  {fill(t.videoDetected, { bpm: Math.round(decoded.bpm), sec: decoded.firstBeatSec.toFixed(2) })}
                </p>
                <div className="mt-3 grid grid-cols-2 gap-3">
                  <label className={fieldLabel} htmlFor="video-bpm">
                    {t.videoBpm}
                    <input
                      id="video-bpm"
                      type="number"
                      min={40}
                      max={240}
                      step={0.5}
                      className={textInput}
                      value={bpmInput}
                      disabled={rendering}
                      onChange={(e) => setBpmInput(e.target.value)}
                    />
                  </label>
                  <label className={fieldLabel} htmlFor="video-first-beat">
                    {t.videoFirstBeat}
                    <input
                      id="video-first-beat"
                      type="number"
                      min={0}
                      step={0.01}
                      className={textInput}
                      value={firstBeatInput}
                      disabled={rendering}
                      onChange={(e) => setFirstBeatInput(e.target.value)}
                    />
                  </label>
                </div>
                <button type="button" onClick={() => void togglePreview()} disabled={rendering || (!previewing && !customTimingValid)} className={`${ghostBtn} mt-3`}>
                  {previewing ? t.videoPreviewStop : t.videoPreview}
                </button>
              </>
            )}
          </div>
        )}

        {effectiveSupport.status === "unsupported" && (
          <p role="alert" className="mt-4 rounded-2xl border border-amber-300/30 bg-amber-400/10 px-4 py-3 text-sm font-semibold text-amber-200">
            {t.videoUnsupported}
          </p>
        )}
        {effectiveSupport.status === "checking" && <p className="mt-4 text-sm text-muted-foreground">{t.loading}</p>}

        {notice && (
          <p role="status" className="mt-4 text-sm font-semibold text-muted-foreground">
            {notice}
          </p>
        )}

        {rendering && (
          <div className="mt-5">
            <div className="flex items-baseline justify-between text-sm font-semibold">
              <span role="status">{fill(t.videoRendering, { pct })}</span>
              {etaSec !== null && <span className="text-muted-foreground">{fill(t.videoEta, { eta: formatClock(etaSec) })}</span>}
            </div>
            <Progress value={pct} className="mt-2" />
            <p className="mt-2 text-xs text-muted-foreground">{t.videoKeepOpen}</p>
          </div>
        )}

        {phase === "done" && result && (
          <p role="status" className="mt-4 rounded-2xl border border-emerald-300/30 bg-emerald-400/10 px-4 py-3 text-sm font-semibold text-emerald-200">
            {fill(t.videoDone, { filename: result.filename, size: formatSize(result.blob.size) })}
          </p>
        )}
        {phase === "error" && error && (
          <p role="alert" className="mt-4 rounded-2xl border border-red-400/30 bg-red-500/15 px-4 py-3 text-sm font-semibold text-red-200">
            {fill(t.videoError, { error })}
          </p>
        )}

        <div className="mt-6 flex flex-wrap items-center justify-end gap-2">
          {rendering ? (
            <button type="button" onClick={cancelRender} className="rounded-full bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-500">
              {t.cancel}
            </button>
          ) : phase === "error" ? (
            <>
              <button type="button" onClick={close} className={ghostBtn}>
                {t.close}
              </button>
              <button
                type="button"
                onClick={() => {
                  setPhase("setup");
                  setError(null);
                }}
                className={pillBtn}
              >
                {t.retry}
              </button>
            </>
          ) : phase === "done" && result ? (
            <>
              <button type="button" onClick={() => saveBlob(result.blob, result.filename)} className={ghostBtn}>
                {t.videoDownloadAgain}
              </button>
              <button type="button" onClick={close} className={pillBtn}>
                {t.close}
              </button>
            </>
          ) : (
            <>
              <button type="button" onClick={close} className={ghostBtn}>
                {t.cancel}
              </button>
              <button type="button" onClick={() => void startRender()} disabled={!canStart} className={pillBtn}>
                {t.videoStart}
              </button>
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
