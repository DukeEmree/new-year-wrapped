/**
 * Three visual worlds, one content layer: slides compose shared blocks from kit.tsx, and each world
 * renders them in its own visual language:
 * - "notifications": the year returns as lock-screen notifications over an aurora wallpaper
 * - "wrapped": saturated section posters, grainy gradients, and bold display typography
 * - "passport": cream passport pages, rubber ink stamps, visa labels, and MRZ footer
 */
import type { Stats, Platform } from "../stats";
import { Children, createContext, useContext, type CSSProperties, type ReactNode } from "react";
import { interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";

export const WORLDS = ["notifications", "wrapped", "passport"] as const;
export type World = (typeof WORLDS)[number];
export const isWorld = (v: unknown): v is World => WORLDS.includes(v as World);

export const WorldContext = createContext<World>("notifications");
export const useWorld = () => useContext(WorldContext);

export type Section = "overture" | "platforms" | Platform | "google" | "steam" | "github" | "coda";

/** Section label and accent color used across worlds */
export const SECTION: Record<Section, { label: string; glyph: string; color: string }> = {
  overture: { label: "Year in review", glyph: "✦", color: "#4c8dff" },
  platforms: { label: "Platforms", glyph: "✦", color: "#4c8dff" },
  whatsapp: { label: "WhatsApp", glyph: "W", color: "#25d366" },
  instagram: { label: "Instagram", glyph: "IG", color: "#e1306c" },
  reddit: { label: "Reddit", glyph: "R", color: "#ff5700" },
  google: { label: "YouTube & Google", glyph: "G", color: "#ff3b30" },
  steam: { label: "Steam", glyph: "S", color: "#5ab4f0" },
  github: { label: "GitHub", glyph: "</>", color: "#a78bfa" },
  coda: { label: "Year's end", glyph: "✦", color: "#8b7bff" },
};

/** Wrapped world palettes: base background, two gradient blobs, accent, and text colors */
export const POSTER: Record<Section, { bg: string; blobs: [string, string]; accent: string; text: string; dim: string }> = {
  overture: { bg: "#1b1846", blobs: ["#5a4ee0", "#b8307a"], accent: "#c6ff3d", text: "#ffffff", dim: "#cfcbe8" },
  platforms: { bg: "#0c3a2c", blobs: ["#0f7a4c", "#2448c0"], accent: "#c6ff3d", text: "#ffffff", dim: "#c3dcd2" },
  whatsapp: { bg: "#c6ff3d", blobs: ["#19d36b", "#33d6c9"], accent: "#0c3a2c", text: "#101407", dim: "#2f3a1c" },
  instagram: { bg: "#ff4f9a", blobs: ["#ff9a3d", "#ff8fcf"], accent: "#1c0612", text: "#1c0612", dim: "#4a1730" },
  reddit: { bg: "#ff6a1f", blobs: ["#ffd23d", "#ff2e55"], accent: "#180700", text: "#180700", dim: "#4a1e08" },
  google: { bg: "#0f1722", blobs: ["#b81d3c", "#2448c0"], accent: "#ffd23d", text: "#ffffff", dim: "#c4ccd8" },
  steam: { bg: "#10213a", blobs: ["#1f56c8", "#11869a"], accent: "#7ef0ff", text: "#ffffff", dim: "#c2d2e6" },
  github: { bg: "#e6e0ff", blobs: ["#7cf0b0", "#a98bff"], accent: "#1b0f3d", text: "#120a2a", dim: "#3e3460" },
  coda: { bg: "#24174f", blobs: ["#b8307a", "#5a35c8"], accent: "#ffd23d", text: "#ffffff", dim: "#d3cbec" },
};

export const PlatformLabel: Record<Platform, string> = { whatsapp: "WhatsApp", instagram: "Instagram", reddit: "Reddit" };

/**
 * Pace multiplier for intra-slide animations. 1 for standalone slides; faster inside films.
 * Slide animations read `useLocalFrame`; WebGL backgrounds stay on real frames.
 */
export const PaceContext = createContext(1);
export const useLocalFrame = () => useCurrentFrame() * useContext(PaceContext);

/** Delays block entrances (local frames) when a film transition covers the entering scene (e.g. passport page turn). */
export const SceneDelayContext = createContext(0);

/** Entrance start frame provided by Sheet to each staggered child */
export const EnterContext = createContext(0);
export const useEnter = () => useContext(EnterContext);

/** Avatar initials: "Community 3" -> "3", "Alex Morgan" -> "AM", "A." -> "A". */
export function initials(label: string): string {
  const num = label.match(/^\p{L}+\s+(\d+)$/u);
  if (num) return num[1];
  const letters = label
    .split(/[\s.]+/)
    .filter(Boolean)
    .map((w) => [...w][0]);
  return letters.slice(0, 2).join("").toUpperCase();
}

/** Full stats provided by the slide registry for ambient details (e.g. peak hour clock) */
export const StatsContext = createContext<Stats | null>(null);
export const useStats = () => useContext(StatsContext);

/** Active slide section provided by Sheet */
export const SectionContext = createContext<Section>("overture");
export const useSection = () => useContext(SectionContext);

/** Stagger Sheet children: first block enters at `first`, subsequent blocks every `step` frames */
export function staggered(children: ReactNode, first = 6, step = 12): ReactNode {
  return Children.toArray(children)
    .filter(Boolean)
    .map((child, i) => (
      <EnterContext.Provider key={i} value={first + i * step}>
        {child}
      </EnterContext.Provider>
    ));
}

/** Entrance spring (0..1) relative to the block's entrance frame */
export function useEntrance(delay = 0, damping = 16): number {
  const frame = useLocalFrame();
  const { fps } = useVideoConfig();
  return spring({ frame: frame - useEnter() - delay, fps, config: { damping, mass: 0.7 } });
}

/** Map spring value to opacity + rise + scale transform */
export const enterStyle = (s: number, rise = 50, scaleFrom = 1): CSSProperties => ({
  opacity: Math.min(1, s * 1.4),
  transform: `translateY(${interpolate(s, [0, 1], [rise, 0])}px) scale(${interpolate(s, [0, 1], [scaleFrom, 1])})`,
});

export const hh = (hour: number) => `${String(hour).padStart(2, "0")}:00`;
