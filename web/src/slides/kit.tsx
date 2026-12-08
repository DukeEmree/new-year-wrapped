/**
 * Shared slide primitives. Slide files only use these components; each primitive delegates
 * rendering to the active visual world (`notifications`, `wrapped`, or `passport`).
 */
import type { FC, ReactNode } from "react";
import { useWorld, type Section } from "./world";
import * as notifications from "./worlds/notifications";
import * as passport from "./worlds/passport";
import * as wrapped from "./worlds/wrapped";

export type SheetProps = { section: Section; year: number; children: ReactNode };
export type TextProps = { children: ReactNode };
/**
 * `mood`: semantic cue for worlds that stage special scenes (ignored if unsupported).
 * flood: rapid arrival burst (DMs); night: after-midnight dim mood; record: standout single record.
 */
export type BigNumberProps = { value: number; prefix?: string; suffix?: string; unit: ReactNode; note?: string; mood?: "flood" | "night" | "record" };
/**
 * `kind`: what a rank row represents.
 * person (default): contact, group, or community (initial badge); source: app or channel; metric: counter (no avatar).
 */
export type RankRow = { label: string; value: number; note?: string; section?: Section; kind?: "person" | "source" | "metric" };
export type RankingProps = { rows: RankRow[]; heading?: string; max?: number };
export type SeriesProps = { values: number[]; labels: [string, string]; heading: string; note?: string };
export type SplitProps = { heading: string; a: { label: string; value: number }; b: { label: string; value: number } };
export type Tile = { key: string; count: number } & ({ emoji: string } | { word: string } | { image: string });
export type TilesProps = { heading: string; items: Tile[] };
export type ClockProps = { hour: number; caption: string };
export type SummaryProps = { rows: { label: string; value: string }[] };

export type Kit = {
  Sheet: FC<SheetProps>;
  Title: FC<TextProps>;
  Accent: FC<TextProps>;
  Caption: FC<TextProps>;
  Strong: FC<TextProps>;
  BigNumber: FC<BigNumberProps>;
  Ranking: FC<RankingProps>;
  Series: FC<SeriesProps>;
  Split: FC<SplitProps>;
  Tiles: FC<TilesProps>;
  Clock: FC<ClockProps>;
  Summary: FC<SummaryProps>;
};

const KITS = { notifications, wrapped, passport } satisfies Record<string, Kit>;

const useKit = (): Kit => KITS[useWorld()];

export const Sheet: Kit["Sheet"] = (p) => {
  const { Sheet: C } = useKit();
  return <C {...p} />;
};
export const Title: Kit["Title"] = (p) => {
  const { Title: C } = useKit();
  return <C {...p} />;
};
export const Accent: Kit["Accent"] = (p) => {
  const { Accent: C } = useKit();
  return <C {...p} />;
};
export const Caption: Kit["Caption"] = (p) => {
  const { Caption: C } = useKit();
  return <C {...p} />;
};
export const Strong: Kit["Strong"] = (p) => {
  const { Strong: C } = useKit();
  return <C {...p} />;
};
export const BigNumber: Kit["BigNumber"] = (p) => {
  const { BigNumber: C } = useKit();
  return <C {...p} />;
};
export const Ranking: Kit["Ranking"] = (p) => {
  const { Ranking: C } = useKit();
  return <C {...p} />;
};
export const Series: Kit["Series"] = (p) => {
  const { Series: C } = useKit();
  return <C {...p} />;
};
export const Split: Kit["Split"] = (p) => {
  const { Split: C } = useKit();
  return <C {...p} />;
};
export const Tiles: Kit["Tiles"] = (p) => {
  const { Tiles: C } = useKit();
  return <C {...p} />;
};
export const Clock: Kit["Clock"] = (p) => {
  const { Clock: C } = useKit();
  return <C {...p} />;
};
export const Summary: Kit["Summary"] = (p) => {
  const { Summary: C } = useKit();
  return <C {...p} />;
};
