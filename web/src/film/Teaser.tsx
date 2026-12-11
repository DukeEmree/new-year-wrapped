/**
 * Teaser intro: a notification drops onto the lock screen with a chime, an inline SVG pointer taps it
 * with a click, and the card expands full-screen into the first slide.
 */
import type { CSSProperties, FC } from "react";
import { AbsoluteFill, Easing, Freeze, interpolate, Sequence, Series, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
// @remotion/media's <Audio> (not remotion's Html5Audio) is the one
// @remotion/web-renderer supports for in-browser renders; it renders
// identically in the CLI renderer (same change as Film.tsx), so the
// teaser sfx work in both the CLI teaser film and the browser export.
import { Audio } from "@remotion/media";
import type { Stats } from "../stats";
import { Sheet } from "../slides/kit";
import { playableSlides, SLIDES } from "../slides/registry";
import { SECTION, WorldContext, type World } from "../slides/world";
import { Film, type FilmProps } from "./Film";
import { TEASER } from "./config";

const CARD = { top: 820, bottom: 1075, side: 56, radius: 42 };
const TARGET = { x: 690, y: 958 };
const HAND = 140;
const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

/** Self-contained pointer hand SVG so teaser renders out of the box without external binaries */
const HandCursor: FC<{ style: CSSProperties }> = ({ style }) => (
  <svg viewBox="0 0 64 64" width={HAND} height={HAND} className="absolute" style={style} aria-hidden>
    <path
      d="M27 4c-2.8 0-5 2.2-5 5v20.5l-4.2-3.7c-2.2-1.9-5.5-1.7-7.4.5-1.7 2-1.7 5 .1 6.9L21 47.4C23.7 52.8 29.2 56 35.2 56h3.3c9.7 0 17.5-7.8 17.5-17.5V27c0-2.8-2.2-5-5-5-1.1 0-2.1.4-3 1v-1c0-2.8-2.2-5-5-5-1.1 0-2.2.4-3 1v-1c0-2.8-2.2-5-5-5-1.1 0-2.2.4-3 1V9c0-2.8-2.2-5-5-5z"
      fill="#ffffff"
      stroke="#0a0c11"
      strokeWidth="3.2"
      strokeLinejoin="round"
    />
  </svg>
);

const CardBody: FC<{ year: number }> = ({ year }) => (
  <div className="px-9 pt-7 pb-8 text-[#f4f6fa]" style={{ fontFamily: "Inter, sans-serif" }}>
    <header className="mb-4 flex items-center gap-4 text-[34px] font-semibold text-[#aab3c2]">
      <span
        className="grid size-[60px] place-items-center rounded-[17px] text-[24px] font-extrabold text-[#0a0c11]"
        style={{ background: SECTION.overture.color }}
      >
        {SECTION.overture.glyph}
      </span>
      <span className="flex-1">Year in review</span>
      <span className="font-medium">now</span>
    </header>
    <p className="text-[50px] leading-[1.15] font-bold">Your {year} wrapped is ready.</p>
    <p className="mt-2 text-[38px] text-[#aab3c2]">Tap to open.</p>
  </div>
);

const Intro: FC<{ year: number; first: string; stats: Stats; world: World }> = ({ year, first, stats, world }) => {
  const frame = useCurrentFrame();
  const { press, notifyAt, frames } = TEASER;
  const fadeIn = interpolate(frame, [0, 10], [0, 1], clamp);
  const card = interpolate(frame, [notifyAt, notifyAt + 14], [0, 1], { ...clamp, easing: Easing.out(Easing.back(1.4)) });
  const move = interpolate(frame, [notifyAt + 16, press - 6], [0, 1], { ...clamp, easing: Easing.out(Easing.cubic) });
  const x = interpolate(move, [0, 1], [1180, TARGET.x]) + Math.sin(move * Math.PI) * 60;
  const y = interpolate(move, [0, 1], [2000, TARGET.y]);
  const hand = frame >= press && frame < press + 4 ? 0.86 : 1;
  const pressed = interpolate(frame, [press, press + 3, press + 8], [1, 0.965, 1], clamp);
  const glow = interpolate(frame, [press, press + 2, press + 10], [0, 1, 0], clamp);
  const ripple = interpolate(frame, [press, press + 12], [0, 1], clamp);
  const open = interpolate(frame, [press + 6, frames], [0, 1], { ...clamp, easing: Easing.inOut(Easing.cubic) });
  const inset = (v: number) => v * (1 - open);
  const Slide = SLIDES.find((s) => s.id === first)!.Component;
  return (
    <AbsoluteFill style={{ background: "#000" }}>
      <AbsoluteFill style={{ opacity: fadeIn * (1 - open * 0.6), transform: `scale(${1 - open * 0.06})` }}>
        <Sheet year={year} section="overture">
          <div />
        </Sheet>
        {open === 0 && (
          <div
            className="absolute rounded-[42px]"
            style={{
              top: CARD.top,
              left: CARD.side,
              right: CARD.side,
              background: `rgba(244,246,250,${0.13 + glow * 0.12})`,
              backdropFilter: "blur(30px)",
              opacity: card,
              transform: `translateY(${(1 - card) * -50}px) scale(${(0.94 + card * 0.06) * pressed})`,
            }}
          >
            <CardBody year={year} />
          </div>
        )}
        <div
          className="absolute rounded-full border-[6px] border-white"
          style={{
            left: TARGET.x - 90 * ripple - 10,
            top: TARGET.y - 90 * ripple - 10,
            width: 180 * ripple + 20,
            height: 180 * ripple + 20,
            opacity: frame >= press ? (1 - ripple) * 0.8 : 0,
          }}
        />
      </AbsoluteFill>
      {open > 0 && (
        <AbsoluteFill
          style={{
            clipPath: `inset(${inset(CARD.top)}px ${inset(CARD.side)}px ${inset(1920 - CARD.bottom)}px ${inset(CARD.side)}px round ${inset(CARD.radius)}px)`,
          }}
        >
          <Freeze frame={0}>
            <Slide stats={stats} world={world} />
          </Freeze>
          <AbsoluteFill style={{ background: `rgba(244,246,250,${0.13 * (1 - open)})` }} />
          <div
            className="absolute"
            style={{ top: inset(CARD.top), left: inset(CARD.side), right: inset(CARD.side), opacity: interpolate(open, [0, 0.35], [1, 0], clamp) }}
          >
            <CardBody year={year} />
          </div>
        </AbsoluteFill>
      )}
      <HandCursor
        style={{
          left: x - 0.42 * HAND,
          top: y - 0.06 * HAND,
          transform: `scale(${hand})`,
          transformOrigin: "42% 6%",
          opacity: fadeIn * (1 - interpolate(open, [0, 0.4], [0, 1], clamp)),
          filter: "drop-shadow(0 10px 18px rgba(0,0,0,0.45))",
        }}
      />
    </AbsoluteFill>
  );
};

const Opening: FC<{ stats: Stats; world: World; first: string }> = ({ stats, world, first }) => (
  <WorldContext.Provider value={world}>
    <Intro year={stats.year} first={first} stats={stats} world={world} />
    <Sequence from={TEASER.notifyAt}>
      <Audio src={staticFile(TEASER.notify)} volume={0.9} />
    </Sequence>
    <Sequence from={TEASER.press}>
      <Audio src={staticFile(TEASER.click)} volume={0.9} />
    </Sequence>
  </WorldContext.Provider>
);

export type TeaserProps = { stats: Stats | null; world: World };

export const Teaser: FC<TeaserProps> = ({ stats, world }) => {
  if (!stats) return null;
  const first = playableSlides(stats).find((s) => s.shows(world));
  if (!first) return null;
  return <Opening stats={stats} world={world} first={first.id} />;
};

export type TeaserFilmProps = FilmProps;

export const TeaserFilm: FC<TeaserFilmProps> = (film) => {
  const { durationInFrames } = useVideoConfig();
  if (!film.stats || !film.ids.length) return null;
  return (
    <AbsoluteFill style={{ background: "#000" }}>
      <Series>
        <Series.Sequence durationInFrames={TEASER.frames}>
          <Opening stats={film.stats} world={film.world} first={film.ids[0]} />
        </Series.Sequence>
        <Series.Sequence durationInFrames={durationInFrames - TEASER.frames}>
          <Film {...film} intro={false} length={durationInFrames - TEASER.frames} />
        </Series.Sequence>
      </Series>
    </AbsoluteFill>
  );
};
