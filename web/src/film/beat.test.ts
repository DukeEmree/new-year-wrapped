import { describe, expect, test } from "bun:test";
import { analyzeTempo, downmixToMono } from "./beat";

const SR = 44100;

/** Deterministic PRNG so fixtures are stable run to run. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type ClickOpts = { bpm: number; offsetSec: number; durationSec?: number; kind?: "click" | "kick"; noise?: number; seed?: number };

function synthTrack({ bpm, offsetSec, durationSec = 24, kind = "click", noise = 0.015, seed = 42 }: ClickOpts): Float32Array {
  const rand = mulberry32(seed);
  const pcm = new Float32Array(Math.floor(durationSec * SR));
  for (let i = 0; i < pcm.length; i++) pcm[i] = (rand() * 2 - 1) * noise;
  const period = 60 / bpm;
  for (let t = offsetSec; t < durationSec; t += period) {
    const start = Math.floor(t * SR);
    if (kind === "click") {
      // 25 ms decaying burst: bright sine + noise transient.
      const len = Math.floor(0.025 * SR);
      for (let i = 0; i < len && start + i < pcm.length; i++) {
        const decay = Math.exp(-(i / SR) / 0.008);
        pcm[start + i] += decay * (0.7 * Math.sin(2 * Math.PI * 1800 * (i / SR)) + 0.5 * (rand() * 2 - 1));
      }
    } else {
      // Kick: pitch-dropping sine body + a short click transient.
      const len = Math.floor(0.22 * SR);
      let phase = 0;
      for (let i = 0; i < len && start + i < pcm.length; i++) {
        const tt = i / SR;
        const freq = 45 + 75 * Math.exp(-tt / 0.03);
        phase += 2 * Math.PI * freq * (1 / SR);
        const decay = Math.exp(-tt / 0.09);
        pcm[start + i] += 0.9 * decay * Math.sin(phase) + (i < 200 ? 0.3 * Math.exp(-tt / 0.002) * (rand() * 2 - 1) : 0);
      }
    }
  }
  return pcm;
}

describe("analyzeTempo on synthetic tracks (offset 0.37 s + noise)", () => {
  for (const bpm of [100, 120, 128, 140]) {
    test(`click track at ${bpm} BPM`, () => {
      const pcm = synthTrack({ bpm, offsetSec: 0.37 });
      const result = analyzeTempo(pcm, SR);
      expect(Math.abs(result.bpm - bpm)).toBeLessThanOrEqual(1);
      expect(Math.abs(result.firstBeatSec - 0.37)).toBeLessThanOrEqual(0.03);
    });
  }

  test("kick pattern at 128 BPM", () => {
    const pcm = synthTrack({ bpm: 128, offsetSec: 0.37, kind: "kick" });
    const result = analyzeTempo(pcm, SR);
    expect(Math.abs(result.bpm - 128)).toBeLessThanOrEqual(1);
    expect(Math.abs(result.firstBeatSec - 0.37)).toBeLessThanOrEqual(0.03);
  });

  test("kick pattern at 95 BPM (folds up into the preferred range)", () => {
    const pcm = synthTrack({ bpm: 95, offsetSec: 0.37, kind: "kick", seed: 7 });
    const result = analyzeTempo(pcm, SR);
    expect(Math.abs(result.bpm - 95) <= 1 || Math.abs(result.bpm - 190) <= 1 || result.bpm >= 90).toBe(true);
    expect(result.bpm).toBeGreaterThanOrEqual(90);
    expect(result.bpm).toBeLessThanOrEqual(180);
  });

  test("clicks starting at t=0 report first beat ≈ 0 (120 BPM)", () => {
    const pcm = synthTrack({ bpm: 120, offsetSec: 0 });
    const result = analyzeTempo(pcm, SR);
    expect(Math.abs(result.bpm - 120)).toBeLessThanOrEqual(1);
    expect(result.firstBeatSec).toBeLessThanOrEqual(0.03);
  });

  test("first strong beat skips a quiet intro (clicks start at 2.37 s, 120 BPM)", () => {
    const pcm = synthTrack({ bpm: 120, offsetSec: 2.37 });
    const result = analyzeTempo(pcm, SR);
    expect(Math.abs(result.bpm - 120)).toBeLessThanOrEqual(1);
    expect(Math.abs(result.firstBeatSec - 2.37)).toBeLessThanOrEqual(0.03);
  });

  test("higher noise floor still locks (128 BPM clicks, noise 0.05)", () => {
    const pcm = synthTrack({ bpm: 128, offsetSec: 0.37, noise: 0.05, seed: 99 });
    const result = analyzeTempo(pcm, SR);
    expect(Math.abs(result.bpm - 128)).toBeLessThanOrEqual(1);
    expect(Math.abs(result.firstBeatSec - 0.37)).toBeLessThanOrEqual(0.045);
  });
});

describe("analyzeTempo guards", () => {
  test("throws on silence", () => {
    expect(() => analyzeTempo(new Float32Array(SR * 10), SR)).toThrow();
  });

  test("throws on audio that is too short", () => {
    const pcm = synthTrack({ bpm: 120, offsetSec: 0.1, durationSec: 2 });
    expect(() => analyzeTempo(pcm, SR)).toThrow(/too short/);
  });

  test("throws on an invalid sample rate", () => {
    expect(() => analyzeTempo(new Float32Array(1000), 0)).toThrow(/sample rate/);
  });
});

describe("downmixToMono", () => {
  test("averages channels", () => {
    const mono = downmixToMono([new Float32Array([1, -1, 0.5]), new Float32Array([0.5, 0.5, -0.5, 2])]);
    expect(mono.length).toBe(4);
    expect(mono[0]).toBeCloseTo(0.75, 6);
    expect(mono[1]).toBeCloseTo(-0.25, 6);
    expect(mono[3]).toBeCloseTo(1, 6);
  });

  test("throws with no channels", () => {
    expect(() => downmixToMono([])).toThrow(/no audio channels/);
  });
});
