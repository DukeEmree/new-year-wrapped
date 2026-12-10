/**
 * Film timing and beat grid. Durations are measured in musical beats so cuts stay locked to your track.
 * Two profiles: `FILM` (readable pace) and `FAST` (punchy 4-beat cuts with beat-synced zoom pulses).
 * Optional audio files live in web/public/music/ (if absent, the film renders silently).
 */
import { FPS } from "../slides/registry";

export type Profile = {
  id: "normal" | "fast";
  bpm: number;
  /** Intra-slide animation speed multiplier (1 for standalone slides) */
  pace: number;
  /** Default slide length in beats */
  slideBeats: number;
  /** Longer slides with dense rankings or captions */
  slowBeats: number;
  /** Within-section and cross-section transition lengths in beats */
  cutBeats: number;
  sectionCutBeats: number;
  introBeats: number;
  outroBeats: number;
  /**
   * true: transitions END on the beat (entering scene lands right on the downbeat).
   * false: transitions START on the beat.
   */
  land: boolean;
  /** Subtle zoom pulse on every beat after the intro */
  pulse: boolean;
  music: string;
  musicVolume: number;
};

/**
 * Default tempo in BPM. Update this value after running `bun run prep-music -- --input <song> --bpm <BPM>`
 * so all scene cuts lock to your song's beat grid.
 */
export const BPM = 120;

export const FILM: Profile = {
  id: "normal",
  bpm: BPM,
  pace: 1.6,
  slideBeats: 8,
  slowBeats: 10,
  cutBeats: 1,
  sectionCutBeats: 2,
  introBeats: 8,
  outroBeats: 10,
  land: false,
  pulse: false,
  music: "music/film.wav",
  musicVolume: 0.8,
};

export const FAST: Profile = {
  id: "fast",
  bpm: BPM,
  pace: 2.6,
  slideBeats: 4,
  slowBeats: 4,
  cutBeats: 0.5,
  sectionCutBeats: 1,
  introBeats: 8,
  outroBeats: 8,
  land: true,
  pulse: true,
  music: "music/film-fast.wav",
  musicVolume: 0.85,
};

export const PROFILES = { normal: FILM, fast: FAST } as const;

/**
 * Profile at a runtime BPM (browser video export: the user's song tempo).
 * `undefined`/invalid BPM keeps the profile untouched, so the CLI film
 * (which never passes a runtime BPM) renders exactly as before.
 */
export function withBpm(p: Profile, bpm?: number): Profile {
  if (bpm === undefined || !Number.isFinite(bpm) || bpm <= 0 || bpm === p.bpm) return p;
  return { ...p, bpm };
}

export const beats = (n: number, bpm = BPM) => (n * 60 * FPS) / bpm;
export const frameAt = (b: number, bpm = BPM) => Math.round(beats(b, bpm));

/** Standalone silent section-only film compositions (`<world>-film-reddit`) */
export const FILM_SECTIONS = ["reddit"] as const;

/** Slides that benefit from extra reading time */
export const SLOW = new Set([
  "wa-people",
  "wa-media",
  "ig-dms",
  "yt-music",
  "google-search",
  "yt-channels",
  "google-photos",
  "steam-purchases",
  "gh-code",
  "coda-summary",
]);

export function sectionOf(id: string) {
  if (id === "opening") return "overture" as const;
  if (id === "platforms") return "platforms" as const;
  if (id.startsWith("wa-")) return "whatsapp" as const;
  if (id.startsWith("ig-")) return "instagram" as const;
  if (id.startsWith("rd-")) return "reddit" as const;
  if (id.startsWith("yt-") || id.startsWith("google-")) return "google" as const;
  if (id.startsWith("steam-")) return "steam" as const;
  if (id.startsWith("gh-")) return "github" as const;
  return "coda" as const;
}

/** Finale needs at least two bars so the notification-clear animation finishes cleanly */
const FINALE = "coda-summary";
const FINALE_MIN_BEATS = 8;

export const sceneBeats = (id: string, p: Profile = FILM) =>
  id === "intro"
    ? p.introBeats
    : id === "outro"
      ? p.outroBeats
      : id === FINALE
        ? Math.max(p.slowBeats, FINALE_MIN_BEATS)
        : SLOW.has(id)
          ? p.slowBeats
          : p.slideBeats;

export function cutBeatsBetween(a: string, b: string, p: Profile = FILM): number {
  if (a === "intro" || b === "outro") return p.sectionCutBeats;
  return sectionOf(a) === sectionOf(b) ? p.cutBeats : p.sectionCutBeats;
}

/**
 * Compute scene/transition frame lengths and downbeat landing positions.
 * Boundaries are rounded from absolute beat positions so rounding error never accumulates.
 */
export function timeline(ids: string[], p: Profile = FILM, bookends = true, intro = bookends) {
  const order = bookends ? [...(intro ? ["intro"] : []), ...ids, "outro"] : ids;
  const at = (b: number) => frameAt(b, p.bpm);
  const cutB = order.slice(1).map((id, i) => cutBeatsBetween(order[i], id, p));
  const starts: number[] = [];
  const ends: number[] = [];
  const landings: number[] = [];
  if (p.land) {
    let land = 0;
    order.forEach((id, i) => {
      landings.push(land);
      starts.push(i === 0 ? 0 : land - cutB[i - 1]);
      land += sceneBeats(id, p);
      ends.push(land);
    });
  } else {
    let start = 0;
    order.forEach((id, i) => {
      starts.push(start);
      landings.push(i === 0 ? 0 : start + cutB[i - 1]);
      const end = start + sceneBeats(id, p);
      ends.push(end);
      if (i < order.length - 1) start = end - cutB[i];
    });
  }
  const scenes = order.map((_, i) => at(ends[i]) - at(starts[i]));
  const cuts = cutB.map((_, i) => at(ends[i]) - at(starts[i + 1]));
  return { order, scenes, cuts, landings, total: at(ends[ends.length - 1] ?? 0) };
}

export const filmDuration = (ids: string[], p: Profile = FILM, bookends = true, intro = bookends) => timeline(ids, p, bookends, intro).total;

/**
 * Teaser intro: a lock-screen notification drops in with a chime, a pointer taps it with a click,
 * and the card expands full-screen into the first slide.
 */
export const TEASER = {
  frames: 84,
  notifyAt: 8,
  press: 60,
  notify: "sfx/notification.wav",
  click: "sfx/click.wav",
} as const;

/** Bar-aligned beat offset where music starts after the teaser intro */
export const TEASER_SONG_BEAT: Record<Profile["id"], number> = { normal: 16, fast: 8 };
