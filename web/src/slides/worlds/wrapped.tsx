/**
 * Wrapped world: saturated section posters with drifting grainy gradients and bold Figtree display type.
 * Accents sweep across like a highlighter stripe. No brand logos or trademarks are copied.
 */
import type { CSSProperties, FC } from "react";
import { AbsoluteFill, AnimatedImage } from "remotion";
import { mediaSrc } from "../media";
import { Count } from "../Count";
import { Grainient } from "../fx/backgrounds";
import { SplitChars } from "../fx/text";
import type { BigNumberProps, ClockProps, RankingProps, SeriesProps, SheetProps, SplitProps, SummaryProps, TextProps, TilesProps } from "../kit";
import { formatNumber, progressAt } from "../utils";
import { enterStyle, hh, POSTER, SECTION, SectionContext, staggered, useEnter, useEntrance, useSection, type Section, useLocalFrame } from "../world";

const TEXT = "var(--w-text)";
const SEED: Record<Section, number> = { overture: 0, platforms: 1, whatsapp: 2, instagram: 3, reddit: 4, google: 5, steam: 7, github: 8, coda: 6 };
const DIM = "var(--w-dim)";

export const Sheet: FC<SheetProps> = ({ section, year, children }) => {
  const p = POSTER[section];
  const head = progressAt(useLocalFrame(), 0, 18);
  return (
    <SectionContext.Provider value={section}>
      <AbsoluteFill
        style={
          {
            background: p.bg,
            color: p.text,
            fontFamily: "Figtree, sans-serif",
            overflow: "hidden",
            "--w-text": p.text,
            "--w-dim": p.dim,
            "--w-accent": p.accent,
            "--w-bg": p.bg,
          } as CSSProperties
        }
      >
        <Grainient colors={[p.bg, p.blobs[0], p.bg, p.blobs[1], p.bg]} seed={SEED[section]} />
        <div className="absolute inset-x-[80px] top-[250px] flex justify-between text-[34px] font-extrabold tracking-[0.06em] uppercase" style={{ opacity: head }}>
          <span>{year}</span>
          <span>{SECTION[section].label}</span>
        </div>
        <div className="absolute inset-x-[80px] top-[330px] bottom-[340px] flex flex-col [justify-content:safe_center] gap-[46px]">{staggered(children)}</div>
      </AbsoluteFill>
    </SectionContext.Provider>
  );
};

export const Title: FC<TextProps> = ({ children }) => (
  <h1 className="text-[104px] leading-[1.04] font-black tracking-[-0.035em]">
    <SplitChars>{children}</SplitChars>
  </h1>
);

/** Highlighter stripe: accent background with inverted text */
export const Accent: FC<TextProps> = ({ children }) => {
  // Sweeps left-to-right alongside the title characters
  const p = progressAt(useLocalFrame(), useEnter() + 6, 22);
  return (
    <span
      className="rounded-[14px] px-[0.16em]"
      style={{
        backgroundImage: "linear-gradient(var(--w-accent), var(--w-accent))",
        backgroundSize: `${p * 100}% 100%`,
        backgroundRepeat: "no-repeat",
        color: p > 0.35 ? "var(--w-bg)" : "var(--w-text)",
        boxDecorationBreak: "clone",
        WebkitBoxDecorationBreak: "clone",
      }}
    >
      {children}
    </span>
  );
};

export const Strong: FC<TextProps> = ({ children }) => <span className="font-extrabold" style={{ color: TEXT }}>{children}</span>;

export const Caption: FC<TextProps> = ({ children }) => (
  <p className="text-[46px] leading-[1.25] font-semibold" style={{ color: DIM, ...enterStyle(useEntrance(), 30) }}>
    {children}
  </p>
);

export const BigNumber: FC<BigNumberProps> = ({ value, prefix, suffix, unit }) => {
  const s = useEntrance(0, 12);
  return (
    <div style={enterStyle(s, 80, 0.85)}>
      <p className="text-[250px] leading-[0.88] font-black tracking-[-0.055em]">
        {prefix}
        <Count value={value} delay={6} duration={50} />
        {suffix}
      </p>
      <p className="mt-5 text-[54px] leading-[1.1] font-extrabold tracking-[-0.02em]">{unit}</p>
    </div>
  );
};

/** Numbered ranking list: oversized index, bold label, right-aligned count */
export const Ranking: FC<RankingProps> = ({ rows, heading }) => {
  const start = useEnter();
  const frame = useLocalFrame();
  const big = rows.length <= 3;
  return (
    <div className="flex flex-col" style={{ gap: big ? 30 : 20 }}>
      {heading && (
        <p className="text-[36px] font-extrabold tracking-[0.06em] uppercase" style={{ color: DIM, opacity: progressAt(frame, start, 16) }}>
          {heading}
        </p>
      )}
      {rows.map((r, i) => (
        <RankLine key={i} index={i} label={r.label} value={r.value} note={r.note} big={big} />
      ))}
    </div>
  );
};

const RankLine: FC<{ index: number; label: string; value: number; note?: string; big: boolean }> = ({ index, label, value, note, big }) => {
  const s = useEntrance(index * 6, 14);
  return (
    <div className="flex items-baseline gap-7" style={enterStyle(s, 50)}>
      <span className="w-[1.1em] shrink-0 font-black tracking-[-0.04em]" style={{ fontSize: big ? 84 : 66, color: index === 0 ? TEXT : DIM }}>
        {index + 1}
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate leading-[1.05] font-black tracking-[-0.03em]" style={{ fontSize: big ? 64 : 58 }}>
          {label}
        </p>
        {note && (
          <p className="mt-1 text-[32px] font-bold" style={{ color: DIM }}>
            {note}
          </p>
        )}
      </div>
      <Count value={value} delay={index * 6 + 4} className="shrink-0 font-extrabold" style={{ fontSize: big ? 56 : 50, color: DIM }} />
    </div>
  );
};

/** Bold rounded bars; peak bar at full opacity, others dimmed */
export const Series: FC<SeriesProps> = ({ values, labels, heading }) => {
  const frame = useLocalFrame();
  const start = useEnter();
  const max = Math.max(...values, 1);
  const peak = values.indexOf(max);
  const H = 280;
  return (
    <div style={{ opacity: progressAt(frame, start, 14) }}>
      <p className="mb-5 text-[36px] font-extrabold tracking-[0.06em] uppercase" style={{ color: DIM }}>
        {heading}
      </p>
      <div className="flex items-end gap-[8px]" style={{ height: H }}>
        {values.map((v, i) => (
          <div
            key={i}
            className="flex-1 rounded-[10px]"
            style={{
              height: Math.max(10, (H * v) / max) * progressAt(frame, start + 6 + i * 1.2, 30),
              background: TEXT,
              opacity: i === peak ? 1 : 0.32,
            }}
          />
        ))}
      </div>
      <div className="mt-4 flex justify-between text-[34px] font-bold" style={{ color: DIM }}>
        <span>{labels[0]}</span>
        <span>{labels[1]}</span>
      </div>
    </div>
  );
};

export const Split: FC<SplitProps> = ({ heading, a, b }) => {
  const frame = useLocalFrame();
  const start = useEnter();
  const grow = progressAt(frame, start + 8, 40);
  const total = Math.max(1, a.value + b.value);
  return (
    <div style={enterStyle(useEntrance(), 40)}>
      <p className="mb-4 text-[36px] font-extrabold tracking-[0.06em] uppercase" style={{ color: DIM }}>
        {heading}
      </p>
      <div className="flex h-[34px] gap-[8px]">
        <div className="rounded-full" style={{ flex: (a.value / total) * grow + 0.0001, background: TEXT }} />
        <div className="rounded-full" style={{ flex: (b.value / total) * grow + 0.0001, background: TEXT, opacity: 0.3 }} />
        <div style={{ flex: 1 - grow }} />
      </div>
      <div className="mt-5 flex justify-between">
        {[a, b].map((side, i) => (
          <div key={i} className={i ? "text-right" : ""}>
            <Count value={side.value} delay={6} className="text-[84px] leading-none font-black tracking-[-0.04em]" />
            <p className="mt-2 text-[36px] font-bold" style={{ color: DIM }}>
              {side.label}
            </p>
          </div>
        ))}
      </div>
    </div>
  );
};

export const Tiles: FC<TilesProps> = ({ heading, items }) => {
  const frame = useLocalFrame();
  return (
    <div>
      <p className="mb-5 text-[36px] font-extrabold tracking-[0.06em] uppercase" style={{ color: DIM, opacity: progressAt(frame, useEnter(), 16) }}>
        {heading}
      </p>
      <div className="flex justify-between gap-3">
        {items.map((t, i) => (
          <TileView key={t.key} tile={t} index={i} />
        ))}
      </div>
    </div>
  );
};

const TileView: FC<{ tile: TilesProps["items"][number]; index: number }> = ({ tile, index }) => {
  const s = useEntrance(6 + index * 5, 10);
  return (
    <div className="flex min-w-0 flex-1 flex-col items-center gap-2" style={enterStyle(s, 40, 0.5)}>
      <div className="grid h-[140px] w-full place-items-center">
        {"emoji" in tile && <span className="text-[110px] leading-none">{tile.emoji}</span>}
        {"word" in tile && <span className="max-w-full truncate text-[48px] font-black tracking-[-0.02em]">{tile.word}</span>}
        {"image" in tile && <AnimatedImage src={mediaSrc(tile.image)} width={136} height={136} fit="contain" />}
      </div>
      <span className="text-[38px] font-extrabold" style={{ color: DIM, fontVariantNumeric: "tabular-nums" }}>
        {formatNumber(tile.count)}
      </span>
    </div>
  );
};

export const Clock: FC<ClockProps> = ({ hour, caption }) => (
  <div style={enterStyle(useEntrance(0, 12), 80, 0.85)}>
    <p className="text-[280px] leading-[0.88] font-black tracking-[-0.055em]" style={{ fontVariantNumeric: "tabular-nums" }}>
      {hh(hour)}
    </p>
    <p className="mt-5 text-[54px] font-extrabold tracking-[-0.02em]">{caption}</p>
  </div>
);

/** Summary card: two-column grid with uppercase labels and bold values */
export const Summary: FC<SummaryProps> = ({ rows }) => {
  const section = useSection();
  const s = useEntrance(0, 14);
  const frame = useLocalFrame();
  const start = useEnter();
  return (
    <div
      className="grid grid-cols-2 gap-x-10 gap-y-11 rounded-[52px] px-12 py-14"
      style={{ background: "var(--w-accent)", color: "var(--w-bg)", ...enterStyle(s, 80, 0.9) }}
      data-section={section}
    >
      {rows.map((r, i) => (
        <div key={r.label} className={i === 0 ? "col-span-2" : "min-w-0"} style={{ opacity: progressAt(frame, start + 10 + i * 4, 20) }}>
          <p className="text-[32px] font-extrabold tracking-[0.05em] uppercase opacity-75">{r.label}</p>
          <p className="truncate leading-[1.05] font-black tracking-[-0.03em]" style={{ fontSize: i === 0 ? 150 : 62 }}>
            {r.value}
          </p>
        </div>
      ))}
    </div>
  );
};
