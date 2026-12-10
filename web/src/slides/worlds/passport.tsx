/**
 * Passport world: the year as a travel passport where every platform is a destination.
 * Cream security paper with subtle guilloche waves, rubber ink stamps, visa labels,
 * perforated year punch, and an MRZ-inspired summary footer.
 */
import type { CSSProperties, FC, ReactNode } from "react";
import { AbsoluteFill, AnimatedImage, Easing, interpolate, useCurrentFrame } from "remotion";
import { mediaSrc } from "../media";
import { Count } from "../Count";
import { BlurWords } from "../fx/text";
import type { BigNumberProps, ClockProps, RankingProps, SeriesProps, SheetProps, SplitProps, SummaryProps, TextProps, TilesProps } from "../kit";
import { formatNumber, progressAt } from "../utils";
import { hh, initials, SceneDelayContext, SectionContext, staggered, useEnter, useLocalFrame, useSection, type Section } from "../world";

const PAPER = "#efe7d6";
const LABEL_PAPER = "#f8f3e8";
const NAVY = "#1f3b4d";
const NAVY_DIM = "#3d5566";
const FONT = "Figtree, sans-serif";

const INK: Record<Section, string> = {
  overture: "#1f3b4d",
  platforms: "#2a4f8f",
  whatsapp: "#13804a",
  instagram: "#c0185a",
  reddit: "#c4410f",
  google: "#b3261e",
  steam: "#1d649e",
  github: "#5b3fc0",
  coda: "#4b3d9a",
};
const ink = (s: Section) => INK[s];

const PAGE: Record<Section, number> = { overture: 1, platforms: 2, whatsapp: 3, instagram: 4, reddit: 5, google: 6, steam: 7, github: 8, coda: 9 };

const inkMask = (seed: number): CSSProperties => {
  const svg =
    `<svg xmlns='http://www.w3.org/2000/svg' width='600' height='600'><filter id='n'>` +
    `<feTurbulence type='fractalNoise' baseFrequency='0.75' numOctaves='2' seed='${seed}'/>` +
    `<feColorMatrix values='0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 -7 0 0 0 4.6'/></filter>` +
    `<rect width='100%' height='100%' filter='url(#n)'/></svg>`;
  const noise = `url("data:image/svg+xml;utf8,${svg.replace(/#/g, "%23")}")`;
  const thin = `linear-gradient(${seed % 2 ? 100 : 260}deg, #000 55%, rgba(0,0,0,0.72))`;
  const image = `${noise}, ${thin}`;
  return {
    maskImage: image,
    WebkitMaskImage: image,
    maskSize: "100% 100%",
    WebkitMaskSize: "100% 100%",
    maskComposite: "intersect",
    WebkitMaskComposite: "source-in",
  };
};

function useStamp(delay = 0) {
  const t = useLocalFrame() - useEnter() - delay;
  const fall = interpolate(t, [0, 6], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: Easing.in(Easing.quad) });
  const recoil = interpolate(t, [6, 8, 12], [1, 0.975, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  return { landed: t >= 6, opacity: fall, scale: interpolate(fall, [0, 1], [1.8, 1]) * recoil };
}

const Guilloche: FC<{ color: string }> = ({ color }) => {
  const f = useCurrentFrame();
  const lines = (count: number, amp: number, freq: number, phase: number, dy: number) =>
    Array.from({ length: count }, (_, k) => {
      const y0 = 140 + k * dy;
      let d = "";
      for (let x = -20; x <= 1100; x += 20) {
        const y = y0 + Math.sin(x * freq + k * 0.55 + phase) * amp + Math.sin(x * freq * 2.3 - k * 0.3) * amp * 0.35;
        d += `${x === -20 ? "M" : "L"}${x} ${y.toFixed(1)} `;
      }
      return d;
    });
  return (
    <svg className="absolute inset-0" width={1080} height={1920} style={{ opacity: 0.2 }}>
      {lines(24, 34, 0.012, f * 0.012, 72).map((d, i) => (
        <path key={`a${i}`} d={d} fill="none" stroke={color} strokeWidth={2} />
      ))}
      {lines(24, 22, 0.019, -f * 0.009 + 1.7, 72).map((d, i) => (
        <path key={`b${i}`} d={d} fill="none" stroke={NAVY} strokeWidth={1.5} opacity={0.6} />
      ))}
    </svg>
  );
};

const DIGITS: Record<string, string[]> = {
  "0": ["01110", "10001", "10011", "10101", "11001", "10001", "01110"],
  "1": ["00100", "01100", "00100", "00100", "00100", "00100", "01110"],
  "2": ["01110", "10001", "00001", "00010", "00100", "01000", "11111"],
  "3": ["11110", "00001", "00001", "01110", "00001", "00001", "11110"],
  "4": ["00010", "00110", "01010", "10010", "11111", "00010", "00010"],
  "5": ["11111", "10000", "11110", "00001", "00001", "10001", "01110"],
  "6": ["00110", "01000", "10000", "11110", "10001", "10001", "01110"],
  "7": ["11111", "00001", "00010", "00100", "01000", "01000", "01000"],
  "8": ["01110", "10001", "10001", "01110", "10001", "10001", "01110"],
  "9": ["01110", "10001", "10001", "01111", "00001", "00010", "01100"],
};
const Punch: FC<{ text: string }> = ({ text }) => (
  <div className="absolute right-[64px] bottom-[240px] flex gap-[18px]" aria-hidden>
    {[...text].map((ch, c) => (
      <div key={c} className="grid grid-cols-5 gap-[5px]">
        {(DIGITS[ch] ?? DIGITS["0"]).flatMap((row, r) =>
          [...row].map((on, i) => (
            <span
              key={`${r}-${i}`}
              className="size-[11px] rounded-full"
              style={on === "1" ? { background: "#d8ccb4", boxShadow: "inset 1px 2px 2px rgba(31,59,77,0.35)" } : undefined}
            />
          )),
        )}
      </div>
    ))}
  </div>
);

export const Sheet: FC<SheetProps> = ({ section, year, children }) => (
  <SectionContext.Provider value={section}>
    <AbsoluteFill style={{ background: PAPER, color: NAVY, fontFamily: FONT }}>
      <Guilloche color={ink(section)} />
      <AbsoluteFill style={{ background: "linear-gradient(90deg, rgba(31,59,77,0.16), transparent 7%, transparent 94%, rgba(31,59,77,0.08))" }} />
      <div className="absolute inset-x-[64px] top-[232px] flex items-baseline justify-between text-[32px] font-bold tracking-[0.14em] uppercase">
        <span>Year passport · {year}</span>
        <span style={{ color: ink(section) }}>Page {String(PAGE[section]).padStart(2, "0")}</span>
      </div>
      <div className="absolute inset-x-[64px] top-[284px] h-[4px] rounded-full" style={{ background: NAVY, opacity: 0.22 }} />
      <Punch text={String(year)} />
      <div className="absolute inset-x-[64px] top-[330px] bottom-[400px] flex flex-col [justify-content:safe_center] gap-[34px]">
        <SceneDelayContext.Consumer>{(delay) => staggered(children, 6 + delay, 12)}</SceneDelayContext.Consumer>
      </div>
    </AbsoluteFill>
  </SectionContext.Provider>
);

export const Title: FC<TextProps> = ({ children }) => (
  <h1 className="text-[88px] leading-[1.03] font-extrabold tracking-[-0.025em]" style={{ textWrap: "balance" }}>
    <BlurWords>{children}</BlurWords>
  </h1>
);

export const Accent: FC<TextProps> = ({ children }) => <span style={{ color: ink(useSection()) }}>{children}</span>;

export const Strong: FC<TextProps> = ({ children }) => <span className="font-bold" style={{ color: NAVY }}>{children}</span>;

export const Caption: FC<TextProps> = ({ children }) => {
  const p = progressAt(useLocalFrame(), useEnter(), 16);
  return (
    <p className="text-[40px] leading-[1.32] font-medium" style={{ color: NAVY_DIM, opacity: p, transform: `translateY(${(1 - p) * 16}px)` }}>
      {children}
    </p>
  );
};

const Stamp: FC<{ color: string; tilt: number; seed: number; delay?: number; children: ReactNode; className?: string; style?: CSSProperties }> = ({
  color,
  tilt,
  seed,
  delay = 0,
  children,
  className = "",
  style,
}) => {
  const s = useStamp(delay);
  return (
    <div
      className={`rounded-[30px] ${className}`}
      style={{
        color,
        border: `7px solid ${color}`,
        boxShadow: `inset 0 0 0 9px ${PAPER}, inset 0 0 0 12px ${color}`,
        opacity: s.opacity * 0.92,
        transform: `rotate(${tilt}deg) scale(${s.scale})`,
        ...inkMask(seed),
        ...style,
      }}
    >
      {children}
    </div>
  );
};

export const BigNumber: FC<BigNumberProps> = ({ value, prefix, suffix, unit, note = "all year" }) => {
  const section = useSection();
  return (
    <div className="flex justify-center py-2">
      <Stamp color={ink(section)} tilt={-4} seed={PAGE[section] * 7} className="px-14 pt-9 pb-10 text-center">
        <p className="text-[32px] font-extrabold tracking-[0.16em] uppercase">Entry · {note}</p>
        <p className="text-[164px] leading-[0.98] font-black tracking-[-0.04em]" style={{ fontVariantNumeric: "tabular-nums" }}>
          {prefix}
          <Count value={value} delay={4} duration={40} />
          {suffix}
        </p>
        <p className="mt-1 text-[44px] leading-[1.15] font-bold">{unit}</p>
      </Stamp>
    </div>
  );
};

const VisaLabel: FC<{ heading?: string; note?: string; children: ReactNode }> = ({ heading, note, children }) => {
  const section = useSection();
  const p = progressAt(useLocalFrame(), useEnter(), 14);
  return (
    <section
      className="shrink-0 overflow-hidden rounded-[22px]"
      style={{
        background: LABEL_PAPER,
        boxShadow: "0 18px 40px -18px rgba(31,59,77,0.45), 0 2px 6px rgba(31,59,77,0.12)",
        opacity: p,
        transform: `translateY(${(1 - p) * 30}px)`,
      }}
    >
      <header
        className="flex items-baseline justify-between gap-6 px-8 py-4 text-[32px] font-extrabold tracking-[0.12em] uppercase"
        style={{
          color: "#ffffff",
          background: `linear-gradient(100deg, ${ink(section)} 0%, ${ink(section)} 55%, #7fb6c9 70%, #d7b8e6 80%, ${ink(section)} 92%)`,
          backgroundSize: "220% 100%",
          backgroundPosition: `${(useCurrentFrame() * 0.8) % 220}% 0`,
        }}
      >
        <span className="min-w-0 truncate">Visa · {heading ?? "record"}</span>
        {note && <span className="shrink-0 text-[32px] tracking-[0.08em] opacity-90">{note}</span>}
      </header>
      <div className="px-8 pt-5 pb-7">{children}</div>
    </section>
  );
};

const hatch = (color: string, solid: boolean): CSSProperties =>
  solid ? { background: color } : { background: `repeating-linear-gradient(-55deg, ${color} 0 6px, transparent 6px 12px)` };

export const Ranking: FC<RankingProps> = ({ rows, heading, max: maxProp }) => {
  const max = maxProp ?? Math.max(...rows.map((r) => r.value), 1);
  const dense = rows.length > 3;
  return (
    <VisaLabel heading={heading ?? "top"}>
      <div className="flex flex-col" style={{ gap: dense ? 18 : 26 }}>
        {rows.map((r, i) => (
          <RankRow key={i} row={r} index={i} max={max} dense={dense} />
        ))}
      </div>
    </VisaLabel>
  );
};

const RankRow: FC<{ row: RankingProps["rows"][number]; index: number; max: number; dense: boolean }> = ({ row, index, max, dense }) => {
  const current = useSection();
  const section = row.section ?? current;
  const s = useStamp(8 + index * 6);
  const grow = progressAt(useLocalFrame(), useEnter() + 14 + index * 6, 26);
  const seal = dense ? 78 : 92;
  return (
    <div className="flex items-center gap-6">
      <span
        className="grid shrink-0 place-items-center rounded-full font-black"
        style={{
          width: seal,
          height: seal,
          color: ink(section),
          border: `5px solid ${ink(section)}`,
          fontSize: seal * 0.36,
          opacity: s.opacity,
          transform: `rotate(${index % 2 ? 9 : -7}deg) scale(${s.scale})`,
          ...inkMask(11 + index),
        }}
      >
        {initials(row.label)}
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-4">
          <span className="min-w-0 flex-1 truncate font-bold" style={{ fontSize: dense ? 44 : 52 }}>
            {row.label}
          </span>
          <Count value={row.value} delay={index * 6 + 10} className="shrink-0 font-black" style={{ fontSize: dense ? 46 : 56, color: ink(section) }} />
        </div>
        <div className="mt-2 flex items-center gap-4">
          <div className="h-[14px] flex-1 rounded-[3px]" style={{ background: "rgba(31,59,77,0.08)" }}>
            <div className="h-full rounded-[3px]" style={{ width: `${Math.max(2, (100 * row.value) / max) * grow}%`, ...hatch(ink(section), index === 0) }} />
          </div>
          {row.note && (
            <span className="shrink-0 text-[32px] font-semibold" style={{ color: NAVY_DIM }}>
              {row.note}
            </span>
          )}
        </div>
      </div>
    </div>
  );
};

export const Series: FC<SeriesProps> = ({ values, labels, heading, note }) => {
  const section = useSection();
  const frame = useLocalFrame();
  const start = useEnter();
  const max = Math.max(...values, 1);
  const peak = values.indexOf(max);
  const H = 240;
  return (
    <VisaLabel heading={heading} note={note}>
      <div className="flex items-end gap-[6px]" style={{ height: H }}>
        {values.map((v, i) => {
          const g = progressAt(frame, start + 8 + i * 1.1, 22);
          return v === 0 ? (
            <div key={i} className="h-[14px] flex-1 rounded-[3px]" style={{ border: `3px dashed rgba(31,59,77,0.3)` }} />
          ) : (
            <div
              key={i}
              className="flex-1 rounded-[3px]"
              style={{ height: Math.max(14, (H * v) / max) * g, ...hatch(i === peak ? ink(section) : "rgba(31,59,77,0.55)", i === peak) }}
            />
          );
        })}
      </div>
      <div className="mt-3 flex justify-between text-[32px] font-bold" style={{ color: NAVY_DIM }}>
        <span>{labels[0]}</span>
        <span>{labels[1]}</span>
      </div>
    </VisaLabel>
  );
};

export const Split: FC<SplitProps> = ({ heading, a, b }) => {
  const section = useSection();
  const grow = progressAt(useLocalFrame(), useEnter() + 16, 30);
  const total = Math.max(1, a.value + b.value);
  return (
    <div>
      <p className="mb-5 text-[32px] font-extrabold tracking-[0.12em] uppercase" style={{ color: NAVY_DIM }}>
        {heading}
      </p>
      <div className="flex justify-between gap-6">
        {[a, b].map((side, i) => (
          <Stamp key={i} color={i ? NAVY : ink(section)} tilt={i ? 5 : -5} seed={30 + i} delay={i * 8} className="min-w-0 flex-1 px-7 pt-6 pb-7 text-center">
            <p className="truncate text-[32px] font-extrabold tracking-[0.1em] uppercase">{side.label}</p>
            <Count value={side.value} delay={4 + i * 8} className="block text-[76px] leading-[1.05] font-black tracking-[-0.03em]" />
          </Stamp>
        ))}
      </div>
      <div className="mt-7 flex h-[18px] gap-[6px]">
        <div className="rounded-[3px]" style={{ flex: (a.value / total) * grow + 0.0001, ...hatch(ink(section), true) }} />
        <div className="rounded-[3px]" style={{ flex: (b.value / total) * grow + 0.0001, ...hatch(NAVY, false) }} />
        <div style={{ flex: 1 - grow }} />
      </div>
    </div>
  );
};

export const Tiles: FC<TilesProps> = ({ heading, items }) => (
  <VisaLabel heading={heading}>
    <div className="flex justify-between gap-3">
      {items.map((t, i) => (
        <TileView key={t.key} tile={t} index={i} />
      ))}
    </div>
  </VisaLabel>
);

const TileView: FC<{ tile: TilesProps["items"][number]; index: number }> = ({ tile, index }) => {
  const s = useStamp(10 + index * 5);
  return (
    <div className="flex min-w-0 flex-1 flex-col items-center gap-2" style={{ opacity: s.opacity, transform: `scale(${s.scale}) rotate(${((index % 3) - 1) * 4}deg)` }}>
      <div className="grid h-[132px] w-full place-items-center">
        {"emoji" in tile && <span className="text-[92px] leading-none">{tile.emoji}</span>}
        {"word" in tile && <span className="max-w-full truncate text-[42px] font-extrabold">{tile.word}</span>}
        {"image" in tile && <AnimatedImage src={mediaSrc(tile.image)} width={124} height={124} fit="contain" />}
      </div>
      <span className="text-[32px] font-black" style={{ color: ink(useSection()), fontVariantNumeric: "tabular-nums" }}>
        {formatNumber(tile.count)}
      </span>
    </div>
  );
};

export const Clock: FC<ClockProps> = ({ hour, caption }) => {
  const section = useSection();
  const s = useStamp(0);
  const c = ink(section);
  const R = 270;
  return (
    <div className="flex flex-col items-center gap-6">
      <div style={{ opacity: s.opacity * 0.92, transform: `rotate(-8deg) scale(${s.scale})`, ...inkMask(42) }}>
        <svg width={R * 2 + 20} height={R * 2 + 20} viewBox={`-10 -10 ${R * 2 + 20} ${R * 2 + 20}`}>
          <defs>
            <path id="passport-arc-top" d={`M ${R - 205} ${R} A 205 205 0 0 1 ${R + 205} ${R}`} />
            <path id="passport-arc-bottom" d={`M ${R - 228} ${R} A 228 228 0 0 0 ${R + 228} ${R}`} />
          </defs>
          <circle cx={R} cy={R} r={R - 6} fill="none" stroke={c} strokeWidth={10} />
          <circle cx={R} cy={R} r={R - 34} fill="none" stroke={c} strokeWidth={4} />
          <text fill={c} fontFamily={FONT} fontWeight={900} fontSize={34} letterSpacing={6}>
            <textPath href="#passport-arc-top" startOffset="50%" textAnchor="middle">
              PEAK ENTRY HOUR
            </textPath>
          </text>
          <text fill={c} fontFamily={FONT} fontWeight={900} fontSize={34} letterSpacing={8}>
            <textPath href="#passport-arc-bottom" startOffset="50%" textAnchor="middle">
              · YEAR PASSPORT ·
            </textPath>
          </text>
          <text x={R} y={R + 52} fill={c} fontFamily={FONT} fontWeight={900} fontSize={150} textAnchor="middle" letterSpacing={-4}>
            {hh(hour)}
          </text>
        </svg>
      </div>
      <p className="text-center text-[42px] font-bold" style={{ color: NAVY_DIM, opacity: s.landed ? 1 : 0 }}>
        {caption}
      </p>
    </div>
  );
};

function mrz(text: string, len = 38): string {
  const ascii = text
    .toUpperCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^A-Z0-9]+/g, "<");
  return (ascii + "<".repeat(len)).slice(0, len);
}

export const Summary: FC<SummaryProps> = ({ rows }) => {
  const section = useSection();
  const frame = useLocalFrame();
  const start = useEnter();
  const mrzP = progressAt(frame, start + rows.length * 5 + 10, 24);
  const line1 = mrz(`P<YEAR<WRAPPED<<${rows[0]?.value ?? ""}`);
  const line2 = mrz(rows.slice(1).map((r) => r.value).join("<<"));
  return (
    <section
      className="rounded-[22px] px-9 pt-8 pb-7"
      style={{ background: LABEL_PAPER, boxShadow: "0 18px 40px -18px rgba(31,59,77,0.45), 0 2px 6px rgba(31,59,77,0.12)" }}
    >
      <div className="grid grid-cols-2 gap-x-8 gap-y-6">
        {rows.map((r, i) => {
          const p = progressAt(frame, start + i * 5, 14);
          return (
            <div key={r.label} className={i === 0 ? "col-span-2" : "min-w-0"} style={{ opacity: p, transform: `translateY(${(1 - p) * 14}px)` }}>
              <p className="text-[32px] font-extrabold tracking-[0.12em] uppercase" style={{ color: NAVY_DIM }}>
                {r.label}
              </p>
              <p className="truncate font-black" style={{ fontSize: i === 0 ? 68 : 46, color: i === 0 ? ink(section) : NAVY }}>
                {r.value}
              </p>
            </div>
          );
        })}
      </div>
      <div className="mt-7 rounded-[10px] px-4 py-3 font-semibold" style={{ background: "rgba(31,59,77,0.07)", fontFamily: "JetBrains Mono, monospace" }}>
        {[line1, line2].map((l, i) => (
          <p key={i} className="text-[32px] leading-[1.35] tracking-[0.06em] whitespace-nowrap" style={{ color: NAVY }}>
            {l.slice(0, Math.round(l.length * mrzP))}
          </p>
        ))}
      </div>
    </section>
  );
};
