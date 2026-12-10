/**
 * Single-piece film composition: intro, all available slides, and closing credits joined by
 * frame-driven transitions locked to the beat grid.
 */
import type { FC, ReactNode } from "react";
import { AbsoluteFill, Easing, interpolate, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
// @remotion/media's <Audio> (not remotion's Html5Audio) is the one
// @remotion/web-renderer supports for in-browser renders; it renders
// identically in the CLI renderer, so the film works in both paths.
import { Audio } from "@remotion/media";
import { linearTiming, TransitionSeries } from "@remotion/transitions";
import type { Stats } from "../stats";
import { SLIDES } from "../slides/registry";
import { formatNumber } from "../slides/utils";
import { PaceContext, PlatformLabel, POSTER, SceneDelayContext, SECTION, WorldContext, type Section, type World } from "../slides/world";
import { Intro, Outro } from "./Bookends";
import { PROFILES, beats, cutBeatsBetween, frameAt, sectionOf, TEASER_SONG_BEAT, timeline, withBpm, type Profile } from "./config";
import { FAST_CUTS, FAST_SECTION_CUTS, pageTurn, punch, SECTION_CUTS, whip } from "./transitions";

type Cut = { kind: "within" | "section"; n: number };

function planCuts(order: string[], p: Profile): Cut[] {
  let within = 0;
  let section = 0;
  return order.slice(1).map((to, i) =>
    cutBeatsBetween(order[i], to, p) === p.cutBeats ? { kind: "within", n: ++within } : { kind: "section", n: section++ },
  );
}

const Pulse: FC<{ bpm: number; from: number; hits: Set<number>; flashes: Map<number, string>; children: ReactNode }> = ({
  bpm,
  from,
  hits,
  flashes,
  children,
}) => {
  const frame = useCurrentFrame();
  const b = frame / beats(1, bpm);
  const n = Math.floor(b + 1e-6);
  const since = (b - n) * beats(1, bpm);
  const on = n >= from;
  const amp = on ? (hits.has(n) ? 0.05 : 0.018) : 0;
  const scale = 1 + amp * Math.exp(-since / 3.2);
  const flash = on ? flashes.get(n) : undefined;
  return (
    <AbsoluteFill style={{ transform: `scale(${scale})` }}>
      {children}
      {flash && since < 6 && <AbsoluteFill style={{ background: flash, opacity: 0.55 * (1 - since / 6), mixBlendMode: "screen" }} />}
    </AbsoluteFill>
  );
};

export type FilmProps = {
  stats: Stats | null;
  world: World;
  ids: string[];
  music: boolean;
  section: Section | null;
  profile: keyof typeof PROFILES;
  length?: number;
  intro?: boolean;
  /**
   * Runtime tempo (browser video export). Omit to use the profile's constant
   * BPM — the CLI path — so durations stay byte-for-byte identical.
   */
  bpm?: number;
  /**
   * Runtime music source URL: a `blob:` URL (the user's song, decoded and
   * trimmed client-side), an absolute/`http(s):` URL, or a `staticFile` path.
   * Omit (undefined) to use the profile's default `music/film.wav` file.
   */
  musicSrc?: string;
  /** Frames trimmed from the start of the music source (user-song first beat). */
  musicTrimFrames?: number;
};

const isAbsoluteSrc = (src: string) => /^(blob:|data:|https?:|\/)/.test(src);

export const Film: FC<FilmProps> = ({ stats, world, ids, music, section, profile, length, intro = true, bpm, musicSrc, musicTrimFrames }) => {
  const { durationInFrames: total } = useVideoConfig();
  const durationInFrames = length ?? total;
  if (!stats) return null;
  const P = withBpm(PROFILES[profile], bpm);
  const colorOf = (id: string) => {
    const s = id === "outro" ? "coda" : sectionOf(id);
    if (world === "wrapped") return P.id === "fast" ? POSTER[s].blobs[0] : POSTER[s].accent;
    return SECTION[s].color;
  };
  const cut = (to: string, plan: Cut, frames: number) => {
    const timing = linearTiming({ durationInFrames: frames, easing: P.land && plan.kind === "section" ? Easing.in(Easing.cubic) : undefined });
    if (world === "passport" && plan.kind === "section") return { timing, presentation: pageTurn() };
    if (P.id === "fast") {
      const list = plan.kind === "within" ? FAST_CUTS : FAST_SECTION_CUTS;
      return { timing, presentation: list[plan.n % list.length]({ color: colorOf(to), dir: plan.n % 2 ? -1 : 1 }) };
    }
    if (plan.kind === "within") return { timing, presentation: plan.n % 2 ? whip({ dir: plan.n % 4 === 1 ? 1 : -1 }) : punch() };
    const make = SECTION_CUTS[plan.n % SECTION_CUTS.length];
    return { timing, presentation: make({ color: colorOf(to), dir: plan.n % 2 ? -1 : 1 }) };
  };

  const o = stats.overall;
  const credits: [string, string][] = [
    ...(o.platforms.length ? [["Starring", o.platforms.map((p) => PlatformLabel[p.name]).join(", ")] as [string, string]] : []),
    ...(o.top_people[0] ? [["Person of the year", o.top_people[0].name] as [string, string]] : []),
    ...(stats.youtube?.music.top_artists[0] ? [["Artist of the year", stats.youtube.music.top_artists[0].name] as [string, string]] : []),
    ...(o.totals.messages > 0 ? [["Messages", formatNumber(o.totals.messages)] as [string, string]] : []),
    ...(o.totals.interactions > 0 ? [["Likes & comments", formatNumber(o.totals.interactions)] as [string, string]] : []),
  ];

  const { order, scenes, cuts, landings } = timeline(ids, P, !section, !section && intro);
  const songFrom = intro || section ? 0 : frameAt(TEASER_SONG_BEAT[P.id], P.bpm);
  const plans = planCuts(order, P);
  const hits = new Set(landings);
  const flashes = new Map(plans.flatMap((c, i) => (c.kind === "section" ? [[landings[i + 1], colorOf(order[i + 1])] as const] : [])));
  const items = [];
  for (let i = 0; i < order.length; i++) {
    const id = order[i];
    if (i > 0) {
      const { timing, presentation } = cut(id, plans[i - 1], cuts[i - 1]);
      items.push(<TransitionSeries.Transition key={`t${i}`} timing={timing} presentation={presentation} />);
    }
    if (id === "intro") {
      items.push(
        <TransitionSeries.Sequence key={id} durationInFrames={scenes[i]}>
          <Intro year={stats.year} messages={o.totals.messages} />
        </TransitionSeries.Sequence>,
      );
    } else if (id === "outro") {
      items.push(
        <TransitionSeries.Sequence key={id} durationInFrames={scenes[i]}>
          <Outro year={stats.year} credits={credits} />
        </TransitionSeries.Sequence>,
      );
    } else {
      const Slide = SLIDES.find((s) => s.id === id)!.Component;
      const turned = world === "passport" && i > 0 && plans[i - 1].kind === "section";
      items.push(
        <TransitionSeries.Sequence key={id} durationInFrames={scenes[i]}>
          <SceneDelayContext.Provider value={turned ? Math.round(cuts[i - 1] * 0.8 * P.pace) : 0}>
            <Slide stats={stats} world={world} />
          </SceneDelayContext.Provider>
        </TransitionSeries.Sequence>,
      );
    }
  }

  const series = <TransitionSeries>{items}</TransitionSeries>;

  return (
    <WorldContext.Provider value={world}>
      <PaceContext.Provider value={P.pace}>
        {P.pulse ? (
          <Pulse bpm={P.bpm} from={section ? 0 : P.introBeats} hits={hits} flashes={flashes}>
            {series}
          </Pulse>
        ) : (
          series
        )}
      </PaceContext.Provider>
      {music && (
        <Audio
          src={musicSrc ? (isAbsoluteSrc(musicSrc) ? musicSrc : staticFile(musicSrc)) : staticFile(P.music)}
          trimBefore={songFrom + (musicTrimFrames ?? 0)}
          volume={(f) =>
            P.musicVolume *
            interpolate(f, [0, P.pulse || songFrom ? 4 : 20, durationInFrames - 75, durationInFrames - 1], [0, 1, 1, 0], {
              extrapolateLeft: "clamp",
              extrapolateRight: "clamp",
            })
          }
        />
      )}
    </WorldContext.Provider>
  );
};
