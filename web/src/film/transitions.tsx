/* oxlint-disable react/only-export-components -- used inside Remotion compositions */
/**
 * Frame-driven film transitions (all Remotion TransitionPresentation implementations).
 * Within-section: whip, punch. Cross-section: wave, pixels, iris, blinds (pageTurn in passport).
 * Fast cut: slam, glitch, zoomThrough, spin; cross-section: shutter, iris, pixels, blinds.
 */
import { useId, type FC, type ReactNode } from "react";
import { AbsoluteFill, Easing, interpolate } from "remotion";
import type { TransitionPresentation, TransitionPresentationComponentProps } from "@remotion/transitions";

type P = { color: string; dir: number };
type Props = TransitionPresentationComponentProps<P>;

const W = 1080;
const H = 1920;
const ease = Easing.bezier(0.7, 0, 0.2, 1);
const make = (component: FC<Props>) => (props: Partial<P> = {}): TransitionPresentation<P> => ({
  component,
  props: { color: "#ffffff", dir: 1, ...props },
});

/** Whip pan: horizontal slide with motion blur at peak velocity */
const Whip: FC<Props> = ({ children, presentationProgress: p, presentationDirection, passedProps }) => {
  const e = ease(p);
  const entering = presentationDirection === "entering";
  const x = (entering ? 1 - e : -e) * W * passedProps.dir;
  const blur = Math.sin(Math.PI * e) * 28;
  return (
    <AbsoluteFill style={{ transform: `translateX(${x}px) skewX(${-Math.sin(Math.PI * e) * 6 * passedProps.dir}deg)`, filter: `blur(${blur}px)` }}>
      {children}
    </AbsoluteFill>
  );
};

/** Punch: outgoing zooms toward camera while incoming snaps into place */
const Punch: FC<Props> = ({ children, presentationProgress: p, presentationDirection }) => {
  const e = ease(p);
  const entering = presentationDirection === "entering";
  const scale = entering ? interpolate(e, [0, 1], [0.72, 1]) : interpolate(e, [0, 1], [1, 1.7]);
  const blur = entering ? (1 - e) * 22 : e * 30;
  return (
    <AbsoluteFill style={{ transform: `scale(${scale})`, filter: `blur(${blur}px)`, opacity: entering ? Math.min(1, e * 2.2) : 1 - e }}>
      {children}
    </AbsoluteFill>
  );
};

/** Wave: rising wavy edge with a section-colored foam stripe */
const Wave: FC<Props> = ({ children, presentationProgress: p, presentationDirection, passedProps }) => {
  if (presentationDirection === "exiting") {
    return <AbsoluteFill style={{ transform: `translateY(${-ease(p) * 260}px)` }}>{children}</AbsoluteFill>;
  }
  const e = ease(p);
  const edge = (lift: number) => {
    const base = interpolate(e, [0, 1], [H + 260, -260]) + lift;
    const amp = 90 * Math.sin(Math.PI * e) + 10;
    const pts: string[] = [];
    for (let x = 0; x <= W; x += 30) {
      const y = base + amp * Math.sin((x / W) * Math.PI * 2.2 + e * 9) + amp * 0.4 * Math.sin((x / W) * Math.PI * 5.3 - e * 13);
      pts.push(`${x} ${y.toFixed(1)}`);
    }
    return `M0 ${H} L${pts.join(" L")} L${W} ${H} Z`;
  };
  return (
    <AbsoluteFill>
      <svg className="absolute inset-0" width={W} height={H} style={{ zIndex: 0 }}>
        <path d={edge(-70)} fill={passedProps.color} />
      </svg>
      <AbsoluteFill style={{ clipPath: `path("${edge(0)}")` }}>{children}</AbsoluteFill>
    </AbsoluteFill>
  );
};

/** Pixel wave: diagonal grid cells expand to reveal the entering scene */
const Pixels: FC<Props> = ({ children, presentationProgress: p, presentationDirection, passedProps }) => {
  const id = useId().replace(/:/g, "");
  if (presentationDirection === "exiting") return <AbsoluteFill>{children}</AbsoluteFill>;
  const cols = 9;
  const rows = 16;
  const cell = W / cols;
  const rects: ReactNode[] = [];
  const flash: ReactNode[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      // Corner distance + deterministic pseudo-random jitter
      const jitter = ((c * 73 + r * 151) % 17) / 17;
      const d = ((passedProps.dir > 0 ? c : cols - 1 - c) / cols + r / rows) / 2;
      const local = interpolate(p, [d * 0.6 + jitter * 0.12, d * 0.6 + jitter * 0.12 + 0.28], [0, 1], {
        extrapolateLeft: "clamp",
        extrapolateRight: "clamp",
        easing: Easing.out(Easing.back(1.6)),
      });
      if (local <= 0) continue;
      const s = cell * Math.min(1.04, local);
      const x = c * cell + (cell - s) / 2;
      const y = r * cell + (cell - s) / 2;
      rects.push(<rect key={`${r}-${c}`} x={x} y={y} width={s} height={s} rx={(1 - Math.min(1, local)) * 30} />);
      if (local < 1) flash.push(<rect key={`f${r}-${c}`} x={x} y={y} width={s} height={s} rx={(1 - local) * 30} fill={passedProps.color} opacity={1 - local} />);
    }
  }
  return (
    <AbsoluteFill>
      <svg width={0} height={0} className="absolute">
        <clipPath id={id}>{rects}</clipPath>
      </svg>
      <AbsoluteFill style={{ clipPath: `url(#${id})` }}>{children}</AbsoluteFill>
      <svg className="absolute inset-0" width={W} height={H}>
        {flash}
      </svg>
    </AbsoluteFill>
  );
};

/** Iris: expanding center circle bordered by a section-colored ring */
const Iris: FC<Props> = ({ children, presentationProgress: p, presentationDirection, passedProps }) => {
  const e = ease(p);
  if (presentationDirection === "exiting") {
    return <AbsoluteFill style={{ transform: `scale(${1 - e * 0.12})`, filter: `brightness(${1 - e * 0.5})` }}>{children}</AbsoluteFill>;
  }
  const r = e * Math.hypot(W, H) * 0.56;
  return (
    <AbsoluteFill>
      <svg className="absolute inset-0" width={W} height={H}>
        <circle cx={W / 2} cy={H / 2} r={r + 60 * Math.sin(Math.PI * e)} fill={passedProps.color} />
      </svg>
      <AbsoluteFill style={{ clipPath: `circle(${r}px at 50% 50%)` }}>{children}</AbsoluteFill>
    </AbsoluteFill>
  );
};

/** Blinds: horizontal bands wipe open top-to-bottom with colored leading edges */
const Blinds: FC<Props> = ({ children, presentationProgress: p, presentationDirection, passedProps }) => {
  const id = useId().replace(/:/g, "");
  if (presentationDirection === "exiting") return <AbsoluteFill>{children}</AbsoluteFill>;
  const n = 8;
  const band = H / n;
  const rects: ReactNode[] = [];
  const leads: ReactNode[] = [];
  for (let i = 0; i < n; i++) {
    const local = interpolate(p, [i * 0.06, i * 0.06 + 0.55], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: ease });
    const w = W * local;
    const x = passedProps.dir > 0 ? 0 : W - w;
    rects.push(<rect key={i} x={x} y={i * band} width={w} height={band + 1} />);
    const lx = passedProps.dir > 0 ? w : W - w - 40;
    if (local > 0 && local < 1) leads.push(<rect key={i} x={lx} y={i * band} width={40} height={band + 1} fill={passedProps.color} />);
  }
  return (
    <AbsoluteFill>
      <svg width={0} height={0} className="absolute">
        <clipPath id={id}>{rects}</clipPath>
      </svg>
      <AbsoluteFill style={{ clipPath: `url(#${id})` }}>{children}</AbsoluteFill>
      <svg className="absolute inset-0" width={W} height={H}>
        {leads}
      </svg>
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------------------------------------
// Fast-cut transitions: short (half/full beat), accelerating to land on the final frame.
// All operate on a single scene copy and return the unmodified entering scene at p=1.
const easeIn = Easing.bezier(0.55, 0, 1, 0.45);

/** Slam: entering scene drops into place while outgoing recedes and dims */
const Slam: FC<Props> = ({ children, presentationProgress: p, presentationDirection }) => {
  const e = easeIn(p);
  if (presentationDirection === "exiting") {
    return <AbsoluteFill style={{ transform: `scale(${1 - 0.12 * e})`, filter: `brightness(${1 - 0.6 * e})` }}>{children}</AbsoluteFill>;
  }
  return (
    <AbsoluteFill style={{ transform: `scale(${interpolate(e, [0, 1], [1.6, 1])}) rotate(${(1 - e) * -4}deg)`, filter: `blur(${(1 - e) * 18}px)`, opacity: Math.min(1, p * 3) }}>
      {children}
    </AbsoluteFill>
  );
};

/** Shutter: center-split doors opening outward with section-colored edges */
const Shutter: FC<Props> = ({ children, presentationProgress: p, presentationDirection, passedProps }) => {
  if (presentationDirection === "exiting") return <AbsoluteFill>{children}</AbsoluteFill>;
  const e = easeIn(p);
  const half = (W / 2) * e;
  const vertical = passedProps.dir < 0;
  const clip = vertical ? `inset(${H / 2 - (H / 2) * e}px 0 ${H / 2 - (H / 2) * e}px 0)` : `inset(0 ${W / 2 - half}px 0 ${W / 2 - half}px)`;
  const bar = 18 * (1 - e) + 4;
  return (
    <AbsoluteFill>
      <AbsoluteFill style={{ clipPath: clip }}>{children}</AbsoluteFill>
      {p < 1 &&
        (vertical ? (
          <>
            <div className="absolute inset-x-0" style={{ top: H / 2 - (H / 2) * e - bar, height: bar, background: passedProps.color }} />
            <div className="absolute inset-x-0" style={{ top: H / 2 + (H / 2) * e, height: bar, background: passedProps.color }} />
          </>
        ) : (
          <>
            <div className="absolute inset-y-0" style={{ left: W / 2 - half - bar, width: bar, background: passedProps.color }} />
            <div className="absolute inset-y-0" style={{ left: W / 2 + half, width: bar, background: passedProps.color }} />
          </>
        ))}
    </AbsoluteFill>
  );
};

/** Zoom-through: outgoing bursts past camera while incoming approaches from behind */
const ZoomThrough: FC<Props> = ({ children, presentationProgress: p, presentationDirection }) => {
  const e = easeIn(p);
  if (presentationDirection === "exiting") {
    return <AbsoluteFill style={{ transform: `scale(${1 + 2.2 * e})`, opacity: 1 - e * e, filter: `blur(${e * 24}px)` }}>{children}</AbsoluteFill>;
  }
  return <AbsoluteFill style={{ transform: `scale(${interpolate(e, [0, 1], [0.82, 1])})`, opacity: Math.min(1, p * 2.5) }}>{children}</AbsoluteFill>;
};

/** Glitch: jittering horizontal slices until snapping clean on the landing beat */
const Glitch: FC<Props> = ({ children, presentationProgress: p, presentationDirection, passedProps }) => {
  if (presentationDirection === "exiting" || p >= 1) return <AbsoluteFill>{children}</AbsoluteFill>;
  // Frame-deterministic pseudo-random jitter
  const step = Math.floor(p * 8);
  const r = (k: number) => {
    const v = Math.sin((step + 1) * 12.9898 + k * 78.233) * 43758.5453;
    return v - Math.floor(v);
  };
  const bands = [0, 1, 2].map((k) => ({ top: r(k * 3 + 1) * H, h: 30 + r(k * 3 + 2) * 120 * (0.4 + p) }));
  const poly = bands.map(({ top, h }) => `polygon(0 ${top}px, 100% ${top}px, 100% ${top + h}px, 0 ${top + h}px)`);
  const x = (r(9) - 0.5) * 220 * passedProps.dir;
  return (
    <AbsoluteFill>
      {poly.map((clip, i) => (
        <AbsoluteFill key={i} style={{ clipPath: clip, transform: `translateX(${x * (i % 2 ? -1 : 1)}px)`, filter: `hue-rotate(${(r(10 + i) - 0.5) * 160}deg)` }}>
          {i === 0 ? children : <div className="absolute inset-0" style={{ background: passedProps.color, opacity: 0.85 }} />}
        </AbsoluteFill>
      ))}
    </AbsoluteFill>
  );
};

/** Spin: entering scene swings in from the side with rotational blur */
const Spin: FC<Props> = ({ children, presentationProgress: p, presentationDirection, passedProps }) => {
  const e = easeIn(p);
  if (presentationDirection === "exiting") {
    return <AbsoluteFill style={{ transform: `rotate(${e * 14 * passedProps.dir}deg) scale(${1 - 0.25 * e})`, opacity: 1 - e }}>{children}</AbsoluteFill>;
  }
  return (
    <AbsoluteFill style={{ transform: `translateX(${(1 - e) * W * 0.6 * passedProps.dir}px) rotate(${(1 - e) * -18 * passedProps.dir}deg)`, filter: `blur(${(1 - e) * 14}px)` }}>
      {children}
    </AbsoluteFill>
  );
};

/** Page turn (passport world cross-section transition): outgoing page lifts and turns left. */
const TURN = 105; // degrees
const PERSPECTIVE = 2400;
/** Screen X of the turning page's right edge */
const turnEdge = (deg: number) => {
  const t = (deg * Math.PI) / 180;
  return W / 2 + (W * Math.cos(t) - W / 2) * (PERSPECTIVE / (PERSPECTIVE - W * Math.sin(t)));
};

const PageTurn: FC<Props> = ({ children, presentationProgress: p, presentationDirection }) => {
  const e = Easing.inOut(Easing.cubic)(p);
  // Clip entering page to the area revealed to the right of the turning page edge
  if (presentationDirection === "entering") {
    if (p >= 1) return <AbsoluteFill>{children}</AbsoluteFill>;
    const edge = Math.max(0, Math.min(W, turnEdge(e * TURN)));
    const shade = (1 - e) * 0.45;
    return (
      <AbsoluteFill style={{ clipPath: `inset(0 0 0 ${edge}px)` }}>
        {children}
        <AbsoluteFill style={{ background: `rgba(12,22,32,${shade})` }} />
        {/* Page shadow cast onto the revealed page */}
        <AbsoluteFill style={{ background: `linear-gradient(90deg, rgba(0,0,0,${0.35 * (1 - e)}) ${edge}px, transparent ${edge + 140}px)` }} />
      </AbsoluteFill>
    );
  }
  return (
    <AbsoluteFill style={{ perspective: PERSPECTIVE }}>
      <AbsoluteFill style={{ transform: `rotateY(${-e * TURN}deg)`, transformOrigin: "0% 50%", backfaceVisibility: "hidden" }}>
        {children}
        {/* Fold shading on the lifting page */}
        <AbsoluteFill style={{ background: `linear-gradient(90deg, rgba(0,0,0,0) 35%, rgba(0,0,0,${0.4 * e}))` }} />
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

export const pageTurn = make(PageTurn);
export const slam = make(Slam);
export const shutter = make(Shutter);
export const zoomThrough = make(ZoomThrough);
export const glitch = make(Glitch);
export const spin = make(Spin);

export const whip = make(Whip);
export const punch = make(Punch);
export const wave = make(Wave);
export const pixels = make(Pixels);
export const iris = make(Iris);
export const blinds = make(Blinds);

/** Cross-section transitions for the normal profile */
export const SECTION_CUTS = [wave, pixels, iris, blinds];

/** Within-section and cross-section transitions for the fast profile */
export const FAST_CUTS = [slam, glitch, zoomThrough, spin];
export const FAST_SECTION_CUTS = [shutter, iris, pixels, blinds];
