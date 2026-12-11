/**
 * In-browser MP4 film export via @remotion/web-renderer (`renderMediaOnWeb`,
 * pinned 4.0.548, loaded lazily so it stays out of the initial bundle).
 *
 * Memory: web-renderer renders one frame at a time and streams each encoded
 * sample into the muxer (mediabunny Output) — raw frames are never buffered.
 * The encoded result is held as a Blob in memory until download (tens of MB
 * for a full 1080p film; a few MB for draft), which is the accepted v1 trade-off.
 *
 * Codec choice is probed at runtime with web-renderer's own
 * `canRenderMediaOnWeb` (WebCodecs `isConfigSupported` underneath, plus its
 * JS AAC/MP3/FLAC encoder fallbacks): prefer H.264/AAC in MP4, then fall back
 * through the candidate list to whatever this browser can actually encode.
 */
import { Film } from "../film/Film";
import { TeaserFilm } from "../film/Teaser";
import { BPM, PROFILES, TEASER, filmDuration, withBpm, type Profile } from "../film/config";
import { FPS, HEIGHT, WIDTH, playableSlides, type SlideDef } from "../slides/registry";
import type { Stats } from "../stats";
import type { World } from "../slides/world";

export type VideoProfileId = "normal" | "fast";

export type OutputPick = {
  container: "mp4" | "webm";
  videoCodec: "h264" | "vp9" | "vp8" | "av1";
  audioCodec: "aac" | "mp3" | "opus" | null;
  extension: "mp4" | "webm";
};

/** Preference order: MP4/H.264 first (plays everywhere), then WebM fallbacks. */
export const OUTPUT_CANDIDATES: ReadonlyArray<Omit<OutputPick, "audioCodec"> & { audioCodec: "aac" | "mp3" | "opus" }> = [
  { container: "mp4", videoCodec: "h264", audioCodec: "aac", extension: "mp4" },
  { container: "mp4", videoCodec: "h264", audioCodec: "mp3", extension: "mp4" },
  { container: "webm", videoCodec: "vp9", audioCodec: "opus", extension: "webm" },
  { container: "webm", videoCodec: "vp8", audioCodec: "opus", extension: "webm" },
  { container: "mp4", videoCodec: "av1", audioCodec: "aac", extension: "mp4" },
  { container: "webm", videoCodec: "av1", audioCodec: "opus", extension: "webm" },
];

export type CanRenderArgs = {
  container: OutputPick["container"];
  videoCodec: OutputPick["videoCodec"];
  audioCodec: OutputPick["audioCodec"];
  width: number;
  height: number;
  scale: number;
  muted: boolean;
};

export type CanRenderResult = { canRender: boolean; resolvedAudioCodec?: string | null };

export type CanRenderFn = (args: CanRenderArgs) => Promise<CanRenderResult>;

async function defaultCanRender(args: CanRenderArgs): Promise<CanRenderResult> {
  const { canRenderMediaOnWeb } = await import("@remotion/web-renderer");
  const res = await canRenderMediaOnWeb({
    container: args.container,
    videoCodec: args.videoCodec,
    audioCodec: args.audioCodec ?? undefined,
    width: args.width,
    height: args.height,
    scale: args.scale,
    muted: args.muted,
  });
  return { canRender: res.canRender, resolvedAudioCodec: res.resolvedAudioCodec };
}

/**
 * First output candidate this browser can encode, or null when none works
 * (no WebCodecs, no encodable codec, ...). `canRender` is injectable for tests.
 */
export async function detectVideoOutput(opts: {
  hasAudio: boolean;
  draft: boolean;
  canRender?: CanRenderFn;
}): Promise<OutputPick | null> {
  const canRender = opts.canRender ?? defaultCanRender;
  const scale = opts.draft ? 0.5 : 1;
  for (const candidate of OUTPUT_CANDIDATES) {
    try {
      const res = await canRender({
        container: candidate.container,
        videoCodec: candidate.videoCodec,
        audioCodec: opts.hasAudio ? candidate.audioCodec : null,
        width: WIDTH,
        height: HEIGHT,
        scale,
        muted: !opts.hasAudio,
      });
      if (res.canRender) {
        return {
          ...candidate,
          audioCodec: opts.hasAudio ? ((res.resolvedAudioCodec as OutputPick["audioCodec"]) ?? candidate.audioCodec) : null,
        };
      }
    } catch {
      // A probing failure for one candidate just moves to the next.
    }
  }
  return null;
}

/**
 * Mobile heuristic for the export UI: phone/tablet-class touch devices get
 * the "desktop Chrome or Edge" message instead of a multi-minute render
 * that would likely run out of memory. Injectable env for tests.
 */
export function looksMobile(env?: { userAgent?: string; coarsePointer?: boolean; width?: number; height?: number }): boolean {
  const ua = env?.userAgent ?? (typeof navigator !== "undefined" ? navigator.userAgent : "");
  if (/Android|iPhone|iPad|iPod|Mobile/i.test(ua)) return true;
  const coarse =
    env?.coarsePointer ??
    (typeof window !== "undefined" && typeof window.matchMedia === "function" ? window.matchMedia("(pointer: coarse)").matches : false);
  const width = env?.width ?? (typeof window !== "undefined" ? window.innerWidth : 0);
  const height = env?.height ?? (typeof window !== "undefined" ? window.innerHeight : 0);
  return coarse && Math.min(width, height) < 900 && Math.max(width, height) <= 1400;
}

/** `wrapped-<theme>-film[-teaser][-fast][-draft].<ext>` per the export spec. */
export function filmFilename(theme: World, profile: VideoProfileId, draft: boolean, extension: string, teaser = false): string {
  return `wrapped-${theme}-film${teaser ? "-teaser" : ""}${profile === "fast" ? "-fast" : ""}${draft ? "-draft" : ""}.${extension}`;
}

/** `wrapped-<theme>-<nn>-<slide-id>.<ext>` (same shape as the PNG filename). */
export function slideVideoFilename(theme: World, indexOneBased: number, slideId: string, extension: string): string {
  return `wrapped-${theme}-${String(indexOneBased).padStart(2, "0")}-${slideId}.${extension}`;
}

export type FilmPlan = { ids: string[]; durationInFrames: number; durationSec: number; profile: Profile; teaser?: boolean };

/** A user-supplied film tempo/first-beat pair is usable only inside these bounds. */
export function isValidFilmTiming(bpm: number, firstBeatSec: number): boolean {
  return Number.isFinite(bpm) && bpm >= 40 && bpm <= 240 && Number.isFinite(firstBeatSec) && firstBeatSec >= 0;
}

/** Frames to trim from the start of a music source whose first beat is at `firstBeatSec`. */
export function musicTrimFramesForFirstBeat(firstBeatSec: number): number {
  return Math.round(firstBeatSec * FPS);
}

/**
 * Slide ids + beat-synced duration for a film at a runtime BPM (mirrors Root.tsx).
 * With `teaser`, the duration is exactly the CLI teaser film's:
 * `TEASER.frames + filmDuration(ids, profile, true, false)` (teaserFilmMetadata) —
 * the Film part runs with `intro={false}`, and its music offset is handled
 * inside Film (TEASER_SONG_BEAT), identically to the CLI.
 */
export function computeFilmPlan(stats: Stats, world: World, profileId: VideoProfileId, bpm: number, teaser = false): FilmPlan {
  const ids = playableSlides(stats).filter((s) => s.shows(world)).map((s) => s.id);
  const profile = withBpm(PROFILES[profileId], bpm);
  const durationInFrames = Math.max(1, teaser ? TEASER.frames + filmDuration(ids, profile, true, false) : filmDuration(ids, profile));
  return { ids, durationInFrames, durationSec: durationInFrames / FPS, profile, ...(teaser ? { teaser: true } : {}) };
}

export type DefaultTrack = {
  file: string;
  bpm: number;
  firstBeat: number;
  durationSec: number;
  license?: string;
  author?: string;
};

/** Parse + validate `music-default/default-track.json` (untrusted site file). */
export function parseDefaultTrack(json: unknown): DefaultTrack {
  if (!json || typeof json !== "object") throw new Error("default-track.json is not an object");
  const o = json as Record<string, unknown>;
  const file = o.file;
  if (typeof file !== "string" || !file || file.includes("..") || file.startsWith("/") || /^[a-z]+:/i.test(file)) {
    throw new Error("default-track.json has an invalid file");
  }
  const num = (key: string, min: number, max: number): number => {
    const v = o[key];
    if (typeof v !== "number" || !Number.isFinite(v) || v < min || v > max) throw new Error(`default-track.json has an invalid ${key}`);
    return v;
  };
  return {
    file,
    bpm: num("bpm", 40, 240),
    firstBeat: num("firstBeat", 0, 3600),
    durationSec: num("durationSec", 1, 86400),
    license: typeof o.license === "string" ? o.license : undefined,
    author: typeof o.author === "string" ? o.author : undefined,
  };
}

/** Fetch the bundled default-track metadata (same-origin; generated at build time). */
export async function loadDefaultTrack(fetchFn: typeof fetch = fetch): Promise<DefaultTrack> {
  const base = (import.meta as unknown as { env?: Record<string, string> }).env?.BASE_URL ?? "./";
  const res = await fetchFn(`${base}music-default/default-track.json`);
  if (!res.ok) throw new Error(`default track metadata fetch failed: HTTP ${res.status}`);
  return parseDefaultTrack(await res.json());
}

export type RenderFilmArgs = {
  composition: { component: typeof Film; id: string; width: number; height: number; fps: number; durationInFrames: number };
  inputProps: Record<string, unknown>;
  scale: number;
  container: OutputPick["container"];
  videoCodec: OutputPick["videoCodec"];
  audioCodec: OutputPick["audioCodec"];
  signal?: AbortSignal;
  onProgress?: (p: { progress: number }) => void;
};

export type RenderFilmResult = { getBlob(): Promise<Blob> };
export type RenderFilmFn = (args: RenderFilmArgs) => Promise<RenderFilmResult>;

/** Same renderMediaOnWeb shape for a single slide composition (see png.ts props). */
export type RenderSlideVideoArgs = {
  composition: { component: SlideDef["Component"]; id: string; width: number; height: number; fps: number; durationInFrames: number };
  inputProps: Record<string, unknown>;
  scale: number;
  container: OutputPick["container"];
  videoCodec: OutputPick["videoCodec"];
  audioCodec: OutputPick["audioCodec"];
  signal?: AbortSignal;
  onProgress?: (p: { progress: number }) => void;
};

export type RenderSlideVideoFn = (args: RenderSlideVideoArgs) => Promise<RenderFilmResult>;

/**
 * Note: renderMediaOnWeb (4.0.548) fires a fire-and-forget licensing usage
 * ping to https://www.remotion.pro after a render (event name + site origin,
 * no user data). The render does not wait for it and is unaffected if it
 * fails. This site's CSP (`connect-src 'self' blob:`) refuses it, so no
 * request ever leaves the origin; the library then logs one console error.
 */
async function defaultRenderer(args: RenderFilmArgs | RenderSlideVideoArgs): Promise<RenderFilmResult> {
  const { renderMediaOnWeb } = await import("@remotion/web-renderer");
  const result = await renderMediaOnWeb({
    composition: args.composition,
    inputProps: args.inputProps,
    scale: args.scale,
    container: args.container,
    videoCodec: args.videoCodec,
    audioCodec: args.audioCodec ?? undefined,
    muted: args.audioCodec === null,
    videoBitrate: args.scale < 1 ? "low" : "high",
    // Free-license key value sanctioned by Remotion for qualifying use.
    licenseKey: "free-license",
    signal: args.signal ?? null,
    onProgress: (p: { progress: number }) => args.onProgress?.({ progress: p.progress }),
  } as unknown as Parameters<typeof renderMediaOnWeb>[0]);
  return { getBlob: () => result.getBlob() };
}

/**
 * Render the beat-synced film (normal or fast) for the current theme.
 * `musicSrc` is a blob:/absolute URL (default track or the user's trimmed
 * song) or undefined for the CLI default file; `hasAudio: false` renders silent.
 * With `teaser: true` the TeaserFilm composition renders instead (same
 * music/BPM/profile/draft options); its sfx always need an audio track,
 * even when `hasAudio` (the film music) is false.
 */
export async function renderFilmVideo(opts: {
  stats: Stats;
  world: World;
  profile: VideoProfileId;
  draft: boolean;
  bpm: number;
  hasAudio: boolean;
  teaser?: boolean;
  musicSrc?: string;
  /** Frames trimmed from the music source start (a track whose first beat is not at 0). */
  musicTrimFrames?: number;
  pick: OutputPick;
  signal?: AbortSignal;
  onProgress?: (progress: number) => void;
  renderer?: RenderFilmFn;
  canRender?: CanRenderFn;
}): Promise<{ blob: Blob; pick: OutputPick }> {
  const teaser = opts.teaser ?? false;
  const plan = computeFilmPlan(opts.stats, opts.world, opts.profile, opts.bpm, teaser);
  const renderer = opts.renderer ?? defaultRenderer;
  // The output needs an audio track when the film has music OR when the
  // teaser sfx play. A pick probed for a silent film has no audio codec;
  // rendering it with audio would silently produce a mute file (muted
  // derives from the null codec). Re-derive the pick for audio up front,
  // and fail loudly if no audio output is encodable.
  const needsAudioTrack = opts.hasAudio || teaser;
  let pick = opts.pick;
  if (needsAudioTrack && pick.audioCodec === null) {
    const derived = await detectVideoOutput({ hasAudio: true, draft: opts.draft, canRender: opts.canRender });
    if (!derived || derived.audioCodec === null) {
      throw new Error("No encodable audio output for film export (audio codec unavailable)");
    }
    pick = derived;
  }
  const result = await renderer({
    composition: {
      component: teaser ? TeaserFilm : Film,
      id: `${opts.world}-film${teaser ? "-teaser" : ""}${opts.profile === "fast" ? "-fast" : ""}`,
      width: WIDTH,
      height: HEIGHT,
      fps: FPS,
      durationInFrames: plan.durationInFrames,
    },
    inputProps: {
      stats: opts.stats,
      world: opts.world,
      ids: plan.ids,
      music: opts.hasAudio,
      section: null,
      profile: opts.profile,
      bpm: opts.bpm,
      ...(opts.musicSrc ? { musicSrc: opts.musicSrc } : {}),
      ...(opts.musicTrimFrames ? { musicTrimFrames: opts.musicTrimFrames } : {}),
    },
    scale: opts.draft ? 0.5 : 1,
    container: pick.container,
    videoCodec: pick.videoCodec,
    audioCodec: needsAudioTrack ? pick.audioCodec : null,
    signal: opts.signal,
    onProgress: (p) => opts.onProgress?.(p.progress),
  });
  // Return the effective pick: the audio re-derive above may have switched
  // container, and the caller must name the file after what was rendered.
  return { blob: await result.getBlob(), pick };
}

/**
 * Render one slide as a silent video at full 1080x1920 (the browser
 * equivalent of scripts/export.mjs's per-slide MP4: same slide
 * composition/props as the PNG path, full slide duration). The codec
 * pick is probed silently unless the caller passes one; the returned
 * pick names the file (`.mp4`, or `.webm` when only WebM encodes).
 */
export async function renderSlideVideo(opts: {
  stats: Stats;
  world: World;
  slide: SlideDef;
  pick?: OutputPick;
  signal?: AbortSignal;
  onProgress?: (progress: number) => void;
  renderer?: RenderSlideVideoFn;
  canRender?: CanRenderFn;
}): Promise<{ blob: Blob; pick: OutputPick }> {
  let pick = opts.pick;
  if (!pick) {
    const detected = await detectVideoOutput({ hasAudio: false, draft: false, canRender: opts.canRender });
    if (!detected) throw new Error("No encodable video output for slide MP4 export");
    pick = detected;
  }
  const renderer = opts.renderer ?? defaultRenderer;
  if (!opts.renderer) {
    // Same best-effort font wait as the PNG path: slides must not fall
    // back to a system font in the render.
    try {
      const { fontsReady } = await import("../fonts");
      await fontsReady;
    } catch {
      // best-effort only
    }
  }
  const result = await renderer({
    composition: {
      component: opts.slide.Component,
      id: opts.slide.id,
      width: WIDTH,
      height: HEIGHT,
      fps: FPS,
      durationInFrames: opts.slide.durationInFrames,
    },
    inputProps: { stats: opts.stats, world: opts.world },
    scale: 1,
    container: pick.container,
    videoCodec: pick.videoCodec,
    // Silent: never carry an audio codec, whatever pick was probed with.
    audioCodec: null,
    signal: opts.signal,
    onProgress: (p) => opts.onProgress?.(p.progress),
  } as RenderSlideVideoArgs);
  return { blob: await result.getBlob(), pick };
}

/** Default tempo used when the film has no music (matches the CLI constant). */
export const SILENT_FILM_BPM = BPM;
