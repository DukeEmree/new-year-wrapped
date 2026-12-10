import { expect, test } from "bun:test";
import { SLIDES } from "../slides/registry";
import { BPM, FAST, FILM, TEASER, beats, cutBeatsBetween, filmDuration, frameAt, sectionOf, TEASER_SONG_BEAT, timeline, withBpm, type Profile } from "./config";

const ids = SLIDES.map((s) => s.id);

test("beat grid matches configured BPM at 30 fps", () => {
  expect(FILM.bpm).toBe(BPM);
  expect(FAST.bpm).toBe(BPM);
  expect(beats(1)).toBeCloseTo((60 * 30) / BPM, 3);
});

test("within-section cuts are shorter than cross-section cuts", () => {
  expect(cutBeatsBetween("wa-people", "wa-groups")).toBe(FILM.cutBeats);
  expect(cutBeatsBetween("wa-media", "ig-dms")).toBe(FILM.sectionCutBeats);
  expect(cutBeatsBetween("intro", "opening")).toBe(FILM.sectionCutBeats);
  expect(cutBeatsBetween("wa-media", "ig-dms", FAST)).toBe(FAST.sectionCutBeats);
  expect(sectionOf("google-photos")).toBe("google");
});

function landedFrames(p: Profile) {
  const { scenes, cuts, total } = timeline(ids, p);
  const landed = [0];
  let start = 0;
  for (let i = 1; i < scenes.length; i++) {
    start += scenes[i - 1] - cuts[i - 1];
    landed.push(start + cuts[i - 1]);
  }
  expect(start + scenes[scenes.length - 1]).toBe(total);
  return landed;
}

test("normal profile: cuts start on beats and WhatsApp lands at beat 20", () => {
  const { order, landings } = timeline(ids, FILM);
  const landed = landedFrames(FILM);
  landed.forEach((f, i) => expect(f).toBe(frameAt(landings[i])));
  expect(landed[order.indexOf("wa-people")]).toBe(frameAt(20));
});

test("fast profile: every scene lands on a bar downbeat", () => {
  const { order, landings } = timeline(ids, FAST);
  const landed = landedFrames(FAST);
  landed.forEach((f, i) => {
    expect(Number.isInteger(landings[i])).toBe(true);
    expect(f).toBe(frameAt(landings[i]));
  });
  expect(landings[order.indexOf("opening")]).toBe(FAST.introBeats);
  expect(landings.slice(1).every((b) => b % 4 === 0)).toBe(true);
});

test("film durations are valid and every scene exceeds its surrounding transitions", () => {
  const normal = filmDuration(ids, FILM) / 30;
  const fast = filmDuration(ids, FAST) / 30;
  expect(normal).toBeGreaterThan(60);
  expect(normal).toBeLessThan(120);
  expect(fast).toBeLessThan(normal * 0.7);
  for (const p of [FILM, FAST]) {
    const { scenes, cuts } = timeline(ids, p);
    scenes.forEach((s, i) => expect(s).toBeGreaterThan((cuts[i - 1] ?? 0) + (cuts[i] ?? 0)));
  }
});

test("runtime bpm rescales durations inversely (120 vs 96 vs 140)", () => {
  const at120 = filmDuration(ids, FILM);
  const at96 = filmDuration(ids, withBpm(FILM, 96));
  const at140 = filmDuration(ids, withBpm(FILM, 140));
  expect(at96).toBeGreaterThan(at120);
  expect(at140).toBeLessThan(at120);
  // Durations are beat counts converted at the tempo; only final-frame rounding differs.
  expect(at96 / at120).toBeCloseTo(120 / 96, 2);
  expect(at140 / at120).toBeCloseTo(120 / 140, 2);
  expect(frameAt(20, 96)).toBe(Math.round((20 * 60 * 30) / 96));
  expect(frameAt(20, 140)).toBe(Math.round((20 * 60 * 30) / 140));
  // Fast profile too, and beat landings stay on integer beats at the runtime tempo.
  const fast128 = withBpm(FAST, 128);
  const { landings } = timeline(ids, fast128);
  landings.forEach((b) => expect(Number.isInteger(b)).toBe(true));
  expect(landings.slice(1).every((b) => b % 4 === 0)).toBe(true);
});

test("withBpm leaves defaults unchanged for undefined/invalid/current bpm", () => {
  expect(withBpm(FILM)).toBe(FILM);
  expect(withBpm(FILM, BPM)).toBe(FILM);
  expect(withBpm(FAST, Number.NaN)).toBe(FAST);
  expect(withBpm(FAST, 0)).toBe(FAST);
  expect(FILM.bpm).toBe(120);
  expect(FAST.bpm).toBe(120);
  expect(FILM.music).toBe("music/film.wav");
  expect(FAST.music).toBe("music/film-fast.wav");
  const custom = withBpm(FILM, 90);
  expect(custom.bpm).toBe(90);
  expect(custom.music).toBe(FILM.music);
  expect(custom.slideBeats).toBe(FILM.slideBeats);
});

test("section-only film omits bookends and handles empty input", () => {
  expect(timeline(["rd-communities", "rd-comments"], FILM, false).order).toEqual(["rd-communities", "rd-comments"]);
  expect(filmDuration([], FILM, false)).toBe(0);
});

test("teaser film omits intro and enters music on a bar boundary", () => {
  expect(TEASER.frames).toBeLessThanOrEqual(5 * 30);
  for (const p of [FILM, FAST]) {
    const full = timeline(ids, p);
    const bare = timeline(ids, p, true, false);
    expect(bare.order).toEqual(full.order.slice(1));
    expect(TEASER_SONG_BEAT[p.id] % 4).toBe(0);
    bare.landings.forEach((b) => expect(Number.isInteger(b * 2)).toBe(true));
  }
  expect(20 - TEASER_SONG_BEAT.normal).toBe(4);
  expect(TEASER_SONG_BEAT.fast).toBe(FAST.introBeats);
});
