/**
 * Notifications world: the year returns as lock-screen notifications over a dark wallpaper
 * with a section-colored aurora. Card timestamps reflect the section's peak hour of the year.
 * Rankings arrive as a stacked notification group (highest rank lands last at the top).
 */
import { createContext, useContext, type CSSProperties, type FC, type ReactNode } from "react";
import { AbsoluteFill, AnimatedImage } from "remotion";
import { mediaSrc } from "../media";
import {
  siBrave,
  siGithub,
  siGoogle,
  siGoogledrive,
  siGooglephotos,
  siInstagram,
  siReddit,
  siSteam,
  siWhatsapp,
  siYoutube,
  type SimpleIcon,
} from "simple-icons";
import type { Stats } from "../../stats";
import { Count } from "../Count";
import { Aurora } from "../fx/backgrounds";
import { BlurWords } from "../fx/text";
import type { BigNumberProps, ClockProps, RankingProps, SeriesProps, SheetProps, SplitProps, SummaryProps, TextProps, TilesProps } from "../kit";
import { formatNumber, progressAt } from "../utils";
import {
  enterStyle,
  hh,
  initials,
  POSTER,
  SECTION,
  SectionContext,
  staggered,
  useEnter,
  useEntrance,
  useLocalFrame,
  useSection,
  useStats,
  type Section,
} from "../world";

const INK = "#0a0c11";
const TEXT = "#f4f6fa";
const DIM = "#aab3c2"; // 8.6:1 contrast on dark wallpaper
const GLASS = "rgba(244,246,250,0.11)";

const color = (s: Section) => SECTION[s].color;
const SEED: Record<Section, number> = { overture: 0, platforms: 1, whatsapp: 2, instagram: 3, reddit: 4, google: 5, steam: 7, github: 8, coda: 6 };

/** Hourly distributions per section (YouTube & Google combines four sources); overture & Steam have no hour series */
const HOURS: Partial<Record<Section, (s: Stats) => (number[] | null | undefined)[]>> = {
  platforms: (s) => [s.overall.hours],
  whatsapp: (s) => [s.whatsapp?.totals.hours],
  instagram: (s) => [s.instagram?.dms.totals.hours],
  reddit: (s) => [s.reddit?.hours],
  google: (s) => [s.youtube?.hours, s.google?.search?.hours, s.google?.apps?.hours, s.google?.photos?.hours],
  github: (s) => [s.github?.hours],
  coda: (s) => [s.overall.hours],
};

/** Peak hour of the year for this section, shown as the notification timestamp. */
const usePeakHour = (section: Section): number | undefined => {
  const stats = useStats();
  const lists = stats ? (HOURS[section]?.(stats) ?? []).filter((l): l is number[] => Boolean(l)) : [];
  if (!lists.length) return undefined;
  const total = Array.from({ length: 24 }, (_, h) => lists.reduce((sum, l) => sum + l[h], 0));
  const max = Math.max(...total);
  return max > 0 ? total.indexOf(max) : undefined;
};

/** Slides without hour data (overture, Steam) center vertically with roomier spacing */
const RoomyContext = createContext(false);
const useRoomy = () => useContext(RoomyContext);

export const Sheet: FC<SheetProps> = ({ section, children }) => {
  const hour = usePeakHour(section);
  return (
    <SectionContext.Provider value={section}>
      <RoomyContext.Provider value={hour === undefined}>
        <AbsoluteFill className="group" style={{ background: INK, color: TEXT, fontFamily: "Inter, sans-serif" }}>
          <div className="absolute inset-0 group-has-[[data-mood=night]]:brightness-[0.3]">
            <Aurora colors={[color(section), POSTER[section].blobs[1], color(section)]} seed={SEED[section]} />
          </div>
          <div className="absolute inset-x-[56px] top-[250px] group-has-[[data-mood=night]]:opacity-55">
            <StatusLine />
          </div>
          <div
            className="absolute inset-x-[56px] bottom-[340px] flex flex-col"
            style={{
              gap: hour === undefined ? 28 : 22,
              top: hour === undefined ? 320 : 330,
              justifyContent: hour === undefined ? "safe center" : "flex-start",
            }}
          >
            {staggered(children)}
          </div>
        </AbsoluteFill>
      </RoomyContext.Provider>
    </SectionContext.Provider>
  );
};

const StatusLine: FC = () => (
  <p className="text-center text-[36px] font-semibold" style={{ color: DIM, opacity: progressAt(useLocalFrame(), 0, 18) }}>
    Year in review
  </p>
);

export const Title: FC<TextProps> = ({ children }) => (
  <h1 className="text-center leading-[1.04] font-bold tracking-[-0.025em]" style={{ fontSize: useRoomy() ? 92 : 84 }}>
    <BlurWords>{children}</BlurWords>
  </h1>
);

export const Accent: FC<TextProps> = ({ children }) => <span style={{ color: color(useSection()) }}>{children}</span>;

export const Strong: FC<TextProps> = ({ children }) => (
  <span className="font-semibold" style={{ color: TEXT }}>
    {children}
  </span>
);

export const Caption: FC<TextProps> = ({ children }) => (
  <p
    className="px-3 text-pretty"
    style={{
      color: DIM,
      ...(useRoomy() ? { fontSize: 42, lineHeight: 1.32 } : { fontSize: 40, lineHeight: 1.28 }),
      ...enterStyle(useEntrance(), 20),
    }}
  >
    {children}
  </p>
);

const AppIcon: FC<{ section: Section; size?: number }> = ({ section, size = 58 }) => (
  <span
    className="grid shrink-0 place-items-center font-extrabold"
    style={{
      width: size,
      height: size,
      borderRadius: size * 0.28,
      background: color(section),
      color: INK,
      fontSize: Math.max(32, size * 0.46),
      letterSpacing: "-0.04em",
    }}
  >
    {SECTION_LOGO[section] ? <Logo icon={SECTION_LOGO[section]} size={size * 0.56} /> : SECTION[section].glyph}
  </span>
);

const SECTION_LOGO: Partial<Record<Section, SimpleIcon>> = {
  whatsapp: siWhatsapp,
  instagram: siInstagram,
  reddit: siReddit,
  google: siGoogle,
  steam: siSteam,
  github: siGithub,
};
const APP_LOGO: Record<string, SimpleIcon> = {
  WhatsApp: siWhatsapp,
  Instagram: siInstagram,
  Reddit: siReddit,
  YouTube: siYoutube,
  Google: siGoogle,
  Brave: siBrave,
  "Google Drive": siGoogledrive,
  "Google Photos": siGooglephotos,
  "Google Fotoğraflar": siGooglephotos,
  GitHub: siGithub,
  Steam: siSteam,
};

const Logo: FC<{ icon: SimpleIcon; size: number }> = ({ icon, size }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" role="img" aria-label={icon.title}>
    <path d={icon.path} />
  </svg>
);

const CameraLogo: FC<{ size: number }> = ({ size }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" role="img" aria-label="Camera">
    <path d="M9.2 3.5h5.6l1.6 2.3H20A2.5 2.5 0 0 1 22.5 8.3v10.2A2.5 2.5 0 0 1 20 21H4a2.5 2.5 0 0 1-2.5-2.5V8.3A2.5 2.5 0 0 1 4 5.8h3.6l1.6-2.3ZM12 9a4.6 4.6 0 1 0 0 9.2A4.6 4.6 0 0 0 12 9Zm0 2.3a2.3 2.3 0 1 1 0 4.6 2.3 2.3 0 0 1 0-4.6Z" fillRule="evenodd" />
  </svg>
);

const SourceIcon: FC<{ row: RankingProps["rows"][number]; size: number }> = ({ row, size }) => {
  const logo = APP_LOGO[row.label] ?? (row.section && SECTION_LOGO[row.section]);
  const camera = row.label === "Camera" || row.label === "Kamera";
  const tinted = row.section !== undefined || logo !== undefined;
  return (
    <span
      className="grid shrink-0 place-items-center font-extrabold"
      style={{
        width: size,
        height: size,
        borderRadius: size * 0.28,
        background: row.section ? color(row.section) : logo ? `#${logo.hex}` : "rgba(244,246,250,0.16)",
        color: tinted ? INK : TEXT,
        fontSize: size * 0.4,
      }}
    >
      {logo ? (
        <Logo icon={logo} size={size * 0.56} />
      ) : camera ? (
        <CameraLogo size={size * 0.56} />
      ) : row.section ? (
        SECTION[row.section].glyph
      ) : (
        [...row.label.trim()][0]?.toUpperCase()
      )}
    </span>
  );
};

const Card: FC<{ note?: string; title?: string; hero?: boolean; icon?: ReactNode; mood?: string; children: ReactNode; style?: CSSProperties }> = ({
  note,
  title,
  hero,
  icon,
  mood,
  children,
  style,
}) => {
  const section = useSection();
  const s = useEntrance();
  const hour = usePeakHour(section);
  const roomy = useRoomy();
  const time = note ?? (hour === undefined ? undefined : hh(hour));
  return (
    <section
      data-mood={mood}
      className={`rounded-[42px] px-9 ${roomy ? "pt-7 pb-8" : "pt-6 pb-7"}`}
      style={{ background: hero ? TEXT : GLASS, color: hero ? INK : TEXT, ...enterStyle(s, -40, 0.94), ...style }}
    >
      <header className={`${roomy ? "mb-5" : "mb-4"} flex items-center gap-4 text-[34px] font-semibold`} style={{ color: hero ? "#4a5263" : DIM }}>
        {icon ?? <AppIcon section={section} size={roomy ? 60 : 70} />}
        <span className="min-w-0 flex-1 truncate">{title ?? SECTION[section].label}</span>
        {time && <span className="shrink-0 font-medium">{time}</span>}
      </header>
      {children}
    </section>
  );
};

const MoonIcon: FC = () => (
  <span className="grid size-[70px] shrink-0 place-items-center rounded-[20px]" style={{ background: SECTION.coda.color }}>
    <svg width="40" height="40" viewBox="0 0 24 24" aria-hidden>
      <path d="M20.5 14.6A8.5 8.5 0 0 1 9.4 3.5a8.5 8.5 0 1 0 11.1 11.1Z" fill={INK} />
    </svg>
  </span>
);

export const BigNumber: FC<BigNumberProps> = ({ value, prefix, suffix, unit, note, mood }) => {
  const night = mood === "night";
  const roomy = useRoomy();
  const card = (
    <Card
      hero={!night}
      note={note ?? (roomy ? "all year" : undefined)}
      mood={mood}
      title={night ? "After midnight" : undefined}
      icon={night ? <MoonIcon /> : undefined}
      style={night ? { background: "rgba(244,246,250,0.13)" } : undefined}
    >
      <p className="leading-[0.95] font-extrabold tracking-[-0.045em]" style={{ fontSize: roomy ? 176 : 150 }}>
        {prefix}
        <Count value={value} delay={8} duration={50} />
        {suffix}
      </p>
      <p className="mt-3 text-[46px] leading-[1.2] font-semibold" style={{ color: night ? DIM : "#2b3240" }}>
        {unit}
      </p>
      {mood === "record" && <Redacted />}
    </Card>
  );
  return mood === "flood" ? <Flood>{card}</Flood> : card;
};

const ARRIVALS = Array.from({ length: 12 }, (_, k) => 10 + k * 4);
const Flood: FC<{ children: ReactNode }> = ({ children }) => {
  const frame = useLocalFrame() - useEnter();
  const k = ARRIVALS.filter((a) => a <= frame).length - 1;
  const bump = k < 0 ? 0 : Math.max(0, 1 - (frame - ARRIVALS[k]) / 4) * (1 - k / ARRIVALS.length);
  const depth = (d: number) => progressAt(frame, ARRIVALS[d * 4], 8);
  return (
    <div className="relative" style={{ paddingBottom: 48 }}>
      {[2, 1].map((d) => (
        <div
          key={d}
          className="absolute inset-x-0 top-0 rounded-[42px]"
          style={{
            bottom: 48,
            background: d === 1 ? "rgba(244,246,250,0.55)" : "rgba(244,246,250,0.28)",
            transformOrigin: "50% 100%",
            transform: `translateY(${d * 24 * depth(d)}px) scale(${1 - d * 0.05})`,
            opacity: depth(d),
          }}
        />
      ))}
      <div className="relative" style={{ transform: `translateY(${bump * -12}px) scale(${1 + bump * 0.012})` }}>
        {children}
      </div>
    </div>
  );
};

const REDACTED = [100, 94, 56];
const Redacted: FC = () => {
  const frame = useLocalFrame() - useEnter();
  return (
    <div className="mt-5 flex flex-col gap-[12px]" aria-hidden>
      {REDACTED.map((w, i) => (
        <div
          key={i}
          className="h-[22px] rounded-full bg-[#d9dde5]"
          style={{ width: `${w * progressAt(frame, 30 + i * 6, 20)}%`, opacity: i === REDACTED.length - 1 ? 0.45 : 1 }}
        />
      ))}
    </div>
  );
};

export const Ranking: FC<RankingProps> = ({ rows, heading, max: maxProp }) => {
  const section = useSection();
  const frame = useLocalFrame();
  const start = useEnter();
  const max = maxProp ?? Math.max(...rows.map((r) => r.value), 1);
  const dense = rows.length > 3;
  return (
    <div className="flex flex-col gap-[10px]">
      <header
        className="flex items-baseline justify-between gap-6 px-3 text-[34px] font-semibold"
        style={{ color: DIM, opacity: progressAt(frame, start, 16) }}
      >
        <span className="min-w-0 truncate">{heading ?? SECTION[section].label}</span>
        <span className="shrink-0 font-medium">{rows.length} notifications</span>
      </header>
      {rows.map((r, i) => (
        <RankCard key={i} row={r} index={i} arrival={rows.length - 1 - i} max={max} section={r.section ?? section} dense={dense} />
      ))}
    </div>
  );
};

const RankCard: FC<{ row: RankingProps["rows"][number]; index: number; arrival: number; max: number; section: Section; dense: boolean }> = ({
  row,
  index,
  arrival,
  max,
  section,
  dense,
}) => {
  const lag = arrival * 7;
  const s = useEntrance(lag);
  const frame = useLocalFrame();
  const grow = progressAt(frame, useEnter() + lag + 10, 40);
  const avatar = dense ? 80 : 88;
  const badge = dense ? 36 : 42;
  const kind = row.kind ?? "person";
  return (
    <div
      className="flex items-center gap-6 rounded-[36px]"
      style={{
        background: index === 0 ? "rgba(244,246,250,0.18)" : GLASS,
        paddingBlock: dense ? 15 : 22,
        paddingInline: kind === "metric" ? 36 : 28,
        ...enterStyle(s, -36, 0.95),
      }}
    >
      {kind === "person" && (
        <span className="relative shrink-0" style={{ width: avatar, height: avatar }}>
          <span
            className="grid size-full place-items-center rounded-full font-bold"
            style={{ background: "rgba(244,246,250,0.16)", color: TEXT, fontSize: avatar * 0.38 }}
          >
            {initials(row.label)}
          </span>
          <span
            className="absolute"
            style={{
              width: badge,
              height: badge,
              right: -8,
              bottom: -6,
              borderRadius: badge * 0.3,
              background: color(section),
              border: `5px solid ${INK}`,
            }}
          />
        </span>
      )}
      {kind === "source" && <SourceIcon row={row} size={avatar} />}
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-4">
          <span className="min-w-0 flex-1 truncate font-semibold" style={{ fontSize: dense ? 46 : 54 }}>
            {row.label}
          </span>
          <Count value={row.value} delay={lag + 6} className="shrink-0 font-bold" style={{ fontSize: dense ? 48 : 58 }} />
        </div>
        <div className="mt-3 flex items-center gap-4">
          <div className="h-[10px] flex-1 overflow-hidden rounded-full" style={{ background: "rgba(244,246,250,0.12)" }}>
            <div className="h-full rounded-full" style={{ width: `${Math.max(2, (100 * row.value) / max) * grow}%`, background: color(section) }} />
          </div>
          {row.note && (
            <span className="shrink-0 text-[32px] font-medium" style={{ color: DIM }}>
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
  const H = useRoomy() ? 230 : 160;
  return (
    <Card title={heading} note={note}>
      <div className="flex items-end gap-[6px]" style={{ height: H }}>
        {values.map((v, i) => {
          const g = progressAt(frame, start + 8 + i * 1.2, 30);
          const ghost = v === 0;
          return (
            <div
              key={i}
              className="flex-1 rounded-[12px]"
              style={{
                height: ghost ? 12 : Math.max(14, (H * v) / max) * g,
                background: ghost ? "rgba(244,246,250,0.12)" : i === peak ? color(section) : "rgba(244,246,250,0.62)",
              }}
            />
          );
        })}
      </div>
      <div className="mt-4 flex justify-between text-[32px] font-medium" style={{ color: DIM }}>
        <span>{labels[0]}</span>
        <span>{labels[1]}</span>
      </div>
    </Card>
  );
};

export const Split: FC<SplitProps> = ({ heading, a, b }) => {
  const section = useSection();
  const grow = progressAt(useLocalFrame(), useEnter() + 10, 40);
  const total = Math.max(1, a.value + b.value);
  return (
    <Card title={heading}>
      <div className="flex justify-between gap-6">
        {[a, b].map((side, i) => (
          <div key={i} className={i ? "text-right" : ""}>
            <p className="text-[36px] font-medium" style={{ color: DIM }}>
              {side.label}
            </p>
            <Count value={side.value} delay={6} className="text-[78px] leading-[1.1] font-extrabold tracking-[-0.03em]" />
          </div>
        ))}
      </div>
      <div className="mt-5 flex h-[22px] gap-[6px]">
        <div className="rounded-full" style={{ flex: (a.value / total) * grow + 0.0001, background: color(section) }} />
        <div className="rounded-full" style={{ flex: (b.value / total) * grow + 0.0001, background: "rgba(244,246,250,0.35)" }} />
        <div style={{ flex: 1 - grow }} />
      </div>
    </Card>
  );
};

export const Tiles: FC<TilesProps> = ({ heading, items }) => (
  <Card title={heading}>
    <div className="flex justify-between gap-3">
      {items.map((t, i) => (
        <TileView key={t.key} tile={t} index={i} />
      ))}
    </div>
  </Card>
);

const TileView: FC<{ tile: TilesProps["items"][number]; index: number }> = ({ tile, index }) => {
  const s = useEntrance(10 + index * 5, 12);
  return (
    <div className="flex min-w-0 flex-1 flex-col items-center gap-2" style={enterStyle(s, 30, 0.6)}>
      <div className="grid h-[136px] w-full place-items-center">
        {"emoji" in tile && <span className="text-[96px] leading-none">{tile.emoji}</span>}
        {"word" in tile && <span className="max-w-full truncate text-[44px] font-bold">{tile.word}</span>}
        {"image" in tile && <AnimatedImage src={mediaSrc(tile.image)} width={128} height={128} fit="contain" />}
      </div>
      <span className="text-[34px] font-semibold" style={{ color: DIM, fontVariantNumeric: "tabular-nums" }}>
        {formatNumber(tile.count)}
      </span>
    </div>
  );
};

export const Clock: FC<ClockProps> = ({ hour, caption }) => {
  const s = useEntrance(0, 18);
  return (
    <div className="text-center" style={enterStyle(s, 30)}>
      <p className="text-[250px] leading-[0.95] font-bold tracking-[-0.05em]" style={{ fontVariantNumeric: "tabular-nums" }}>
        {hh(hour)}
      </p>
      <p className="mt-2 text-[42px] font-semibold" style={{ color: DIM }}>
        {caption}
      </p>
    </div>
  );
};

const CLEAR = { pill: 50, press: 84, sweep: 90, hero: 112 };

/** "12,345" -> 12345; returns null if not a plain formatted integer */
const asNumber = (v: string) => (/^[\d,]+$/.test(v) ? Number(v.replace(/,/g, "")) : null);

export const Summary: FC<SummaryProps> = ({ rows }) => {
  const frame = useLocalFrame() - useEnter();
  const [lead, ...rest] = rows;
  const facts = rest.filter((r) => r.label !== "Peak hour").slice(0, 4);
  const total = lead ? asNumber(lead.value) : null;
  const h = progressAt(frame, CLEAR.hero, 22);
  const pill = progressAt(frame, CLEAR.pill, 12) * (1 - progressAt(frame, CLEAR.sweep, 10));
  const pressed = frame >= CLEAR.press && frame < CLEAR.press + 5;
  const ripple = progressAt(frame, CLEAR.press, 14);
  return (
    <div className="grid">
      <div className="flex flex-col gap-[12px] [grid-area:1/1]" style={{ visibility: frame < CLEAR.hero + 4 ? "visible" : "hidden" }}>
        <div className="flex items-center justify-between px-3">
          <span className="text-[34px] font-semibold" style={{ color: DIM, opacity: progressAt(frame, 0, 16) }}>
            {rows.length} notifications
          </span>
          <span
            className="relative rounded-full px-7 py-3 text-[34px] font-semibold"
            style={{ background: pressed ? "rgba(244,246,250,0.3)" : GLASS, opacity: pill, transform: `scale(${pressed ? 0.94 : 1})` }}
          >
            Clear all
            <span
              className="absolute inset-0 rounded-full border-[5px] border-white"
              style={{ opacity: frame >= CLEAR.press ? (1 - ripple) * 0.7 : 0, transform: `scale(${1 + ripple * 0.35})` }}
            />
          </span>
        </div>
        {rows.map((r, i) => (
          <SummaryRow key={r.label} label={r.label} value={r.value} index={i} frame={frame} />
        ))}
      </div>
      {lead && (
        <Card
          hero
          title="Year in review"
          style={{ alignSelf: "center", gridArea: "1 / 1", opacity: h, transform: `translateY(${(1 - h) * -60}px) scale(${0.94 + 0.06 * h})` }}
        >
          <p className="text-[176px] leading-[0.95] font-extrabold tracking-[-0.045em]">
            {total === null ? lead.value : <Count value={total} delay={CLEAR.hero + 6} duration={50} />}
          </p>
          <p className="mt-3 text-[46px] leading-[1.2] font-semibold text-[#2b3240]">{lead.label.toLowerCase()}</p>
          {facts.length > 0 && (
            <dl className="mt-7 grid grid-cols-2 gap-x-8 gap-y-6 border-t-[3px] border-[#d9dde5] pt-7">
              {facts.map((f, i) => (
                <div key={f.label} className="min-w-0" style={{ opacity: progressAt(frame, CLEAR.hero + 14 + i * 5, 14) }}>
                  <dt className="truncate text-[32px] font-semibold text-[#4a5263]">{f.label}</dt>
                  <dd className="truncate text-[48px] leading-[1.15] font-bold">{f.value}</dd>
                </div>
              ))}
            </dl>
          )}
        </Card>
      )}
    </div>
  );
};

const SummaryRow: FC<{ label: string; value: string; index: number; frame: number }> = ({ label, value, index, frame }) => {
  const s = useEntrance(index * 5);
  const out = progressAt(frame, CLEAR.sweep + index * 2, 14);
  return (
    <div
      className="flex items-baseline justify-between gap-6 rounded-[32px] px-8 py-[20px]"
      style={{ background: GLASS, ...enterStyle(s, -24, 0.96), ...(out > 0 && { opacity: 1 - out, transform: `translateX(${out * 1150}px)` }) }}
    >
      <span className="shrink-0 text-[36px] font-medium" style={{ color: DIM }}>
        {label}
      </span>
      <span className="truncate text-[50px] font-bold">{value}</span>
    </div>
  );
};
