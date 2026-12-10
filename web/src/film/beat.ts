/**
 * Tempo + first-beat detection over mono PCM. Pure functions (no audio APIs)
 * so they are unit-testable with synthetic click/kick tracks.
 *
 * Pipeline: short-time energy flux (onset envelope) -> autocorrelation for a
 * coarse tempo in 70–180 BPM -> comb refinement over (bpm, phase) at the
 * envelope's 5 ms resolution -> first strong beat on that grid, refined to
 * the raw-PCM attack. Deterministic; no external libraries.
 */

export type BeatAnalysis = {
  /** Detected tempo, rounded to 0.1 BPM (folded into the 90–160 preferred range when possible). */
  bpm: number;
  /** Time of the first strong beat on the grid, in seconds (rounded to ms). */
  firstBeatSec: number;
  /** Mean onset strength on the final grid, 0..~1 (diagnostic only). */
  strength: number;
};

const MIN_BPM = 70;
const MAX_BPM = 180;
const MAX_ANALYSIS_SEC = 90;
const MIN_ANALYSIS_SEC = 4;
/** Onset-envelope hop in seconds (5 ms). */
const HOP_SEC = 0.005;
/** RMS window (~23 ms at 44.1 kHz) for the energy-flux envelope. */
const WINDOW_SEC = 0.023;

function onsetEnvelope(pcm: Float32Array, sampleRate: number): { env: Float32Array; rate: number } {
  const hop = Math.max(1, Math.round(sampleRate * HOP_SEC));
  const win = Math.max(hop, Math.round(sampleRate * WINDOW_SEC));
  const frames = Math.max(0, Math.floor(pcm.length / hop) - 1);
  // Prefix sums of squares so each trailing RMS window is O(1).
  const prefix = new Float64Array(pcm.length + 1);
  for (let i = 0; i < pcm.length; i++) prefix[i + 1] = prefix[i] + pcm[i] * pcm[i];
  const rmsAt = (end: number) => {
    const start = Math.max(0, end - win);
    const count = end - start;
    return count > 0 ? Math.sqrt(Math.max(0, (prefix[end] - prefix[start]) / count)) : 0;
  };
  const raw = new Float32Array(frames);
  let prev = rmsAt(hop);
  for (let i = 1; i < frames; i++) {
    const rms = rmsAt((i + 1) * hop);
    raw[i] = Math.max(0, rms - prev);
    prev = rms;
  }
  // Normalize by a high percentile (robust to one huge transient), then a
  // 3-tap smoothing pass to suppress single-hop jitter.
  const sorted = Float32Array.from(raw).sort();
  const norm = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.99))] || 0;
  if (norm <= 0) throw new Error("no beats detected (silent or flat audio)");
  const env = new Float32Array(frames);
  for (let i = 0; i < frames; i++) {
    const a = raw[Math.max(0, i - 1)] / norm;
    const b = raw[i] / norm;
    const c = raw[Math.min(frames - 1, i + 1)] / norm;
    env[i] = (a + 2 * b + c) / 4;
  }
  return { env, rate: sampleRate / hop };
}

/** Sliding max over ±`radius` hops, so grid scoring tolerates a few ms of jitter. */
function slidingMax(env: Float32Array, radius: number): Float32Array {
  const out = new Float32Array(env.length);
  for (let i = 0; i < env.length; i++) {
    let m = 0;
    for (let k = -radius; k <= radius; k++) {
      const v = env[i + k];
      if (v !== undefined && v > m) m = v;
    }
    out[i] = m;
  }
  return out;
}

function envAt(env: Float32Array, rate: number, tSec: number): number {
  const i = Math.round(tSec * rate);
  return i >= 0 && i < env.length ? env[i] : 0;
}

/** Mean onset strength of beats at `phase + k·period` (0 if fewer than 4 beats fit). */
function combScore(env: Float32Array, rate: number, bpm: number, phaseSec: number, durationSec: number): number {
  const period = 60 / bpm;
  const count = Math.floor((durationSec - phaseSec) / period) + 1;
  if (count < 4) return 0;
  let sum = 0;
  for (let k = 0; k < count; k++) sum += envAt(env, rate, phaseSec + k * period);
  return sum / count;
}

function bestPhase(env: Float32Array, rate: number, bpm: number, durationSec: number): { phase: number; score: number } {
  const period = 60 / bpm;
  const step = 1 / rate;
  let best = { phase: 0, score: -1 };
  for (let phase = 0; phase < period; phase += step) {
    const score = combScore(env, rate, bpm, phase, durationSec);
    if (score > best.score) best = { phase, score };
  }
  return best;
}

/** Coarse tempo from the onset envelope's autocorrelation over 70–180 BPM lags. */
function coarseBpm(env: Float32Array, rate: number): number {
  let mean = 0;
  for (const v of env) mean += v;
  mean /= Math.max(1, env.length);
  const centered = Float32Array.from(env, (v) => v - mean);
  const minLag = Math.max(1, Math.floor((60 / MAX_BPM) * rate));
  const maxLag = Math.min(centered.length >> 1, Math.ceil((60 / MIN_BPM) * rate));
  let bestLag = minLag;
  let bestScore = -Infinity;
  for (let lag = minLag; lag <= maxLag; lag++) {
    let sum = 0;
    const n = centered.length - lag;
    for (let i = 0; i < n; i++) sum += centered[i] * centered[i + lag];
    const score = sum / n;
    if (score > bestScore) {
      bestScore = score;
      bestLag = lag;
    }
  }
  return 60 / (bestLag / rate);
}

/**
 * Refine an envelope-grid beat position to the raw attack: scan short forward
 * RMS windows around the estimate and walk back from the peak to 25% of it.
 */
function refineOnset(pcm: Float32Array, sampleRate: number, approxSec: number): number {
  const win = Math.max(1, Math.round(sampleRate * 0.005));
  const lo = Math.max(0, approxSec - 0.09);
  const hi = Math.min(pcm.length / sampleRate - 0.005, approxSec + 0.09);
  if (hi <= lo) return approxSec;
  const steps = Math.floor((hi - lo) / 0.001);
  const series = new Float32Array(steps + 1);
  let peakIdx = 0;
  for (let s = 0; s <= steps; s++) {
    const start = Math.floor((lo + s * 0.001) * sampleRate);
    let sum = 0;
    for (let i = start; i < Math.min(pcm.length, start + win); i++) sum += pcm[i] * pcm[i];
    series[s] = Math.sqrt(sum / win);
    if (series[s] > series[peakIdx]) peakIdx = s;
  }
  const threshold = series[peakIdx] * 0.25;
  let idx = peakIdx;
  while (idx > 0 && series[idx - 1] > threshold) idx--;
  return lo + idx * 0.001;
}

/** Average channel buffers into one mono signal (for `decodeAudioData` results). */
export function downmixToMono(channels: Float32Array[]): Float32Array {
  if (channels.length === 0) throw new Error("no audio channels");
  const len = Math.max(...channels.map((c) => c.length));
  const out = new Float32Array(len);
  for (const ch of channels) {
    for (let i = 0; i < ch.length; i++) out[i] += ch[i];
  }
  const gain = 1 / channels.length;
  for (let i = 0; i < len; i++) out[i] *= gain;
  return out;
}

/**
 * Detect tempo (70–180 BPM, folded to the preferred 90–160 range) and the
 * first strong beat of mono PCM at `sampleRate`. Only the first
 * {@link MAX_ANALYSIS_SEC} seconds are analyzed.
 */
export function analyzeTempo(pcm: Float32Array, sampleRate: number): BeatAnalysis {
  if (!Number.isFinite(sampleRate) || sampleRate <= 0) throw new Error("invalid sample rate");
  const durationSec = pcm.length / sampleRate;
  if (durationSec < MIN_ANALYSIS_SEC) throw new Error("audio too short to detect a tempo (need at least a few seconds)");
  const slice = durationSec > MAX_ANALYSIS_SEC ? pcm.subarray(0, Math.floor(MAX_ANALYSIS_SEC * sampleRate)) : pcm;
  const sliceSec = slice.length / sampleRate;

  const { env, rate } = onsetEnvelope(slice, sampleRate);
  const envMax = slidingMax(env, 2);

  // Coarse tempo, then comb-refine bpm (phase re-optimized per candidate):
  // a ±6% sweep at 0.25 BPM, then a ±0.5% sweep at 0.05 BPM around the winner.
  let refined = coarseBpm(env, rate);
  for (const [span, step] of [
    [0.06, 0.25],
    [0.005, 0.05],
  ] as const) {
    let bestScore = -1;
    const winner = { bpm: refined };
    for (let bpm = refined * (1 - span); bpm <= refined * (1 + span); bpm += step) {
      const { score } = bestPhase(envMax, rate, bpm, sliceSec);
      if (score > bestScore) {
        bestScore = score;
        winner.bpm = bpm;
      }
    }
    refined = winner.bpm;
  }

  // Fold into the preferred 90–160 range (a double/half grid lands on its beats too).
  let bpm = refined;
  if (bpm < 90 && bpm * 2 <= MAX_BPM + 2) bpm *= 2;
  else if (bpm > 160) bpm /= 2;

  const period = 60 / bpm;
  const { phase, score } = bestPhase(envMax, rate, bpm, sliceSec);

  // First strong beat: earliest grid position reaching 30% of the grid's peak
  // (quiet intro beats count; pre-music grid positions sit at ~0 and never qualify).
  const strengths: number[] = [];
  for (let t = phase; t < sliceSec; t += period) strengths.push(envAt(envMax, rate, t));
  const peak = Math.max(...strengths);
  if (peak <= 0) throw new Error("no beats detected");
  const firstIdx = strengths.findIndex((s) => s >= peak * 0.3);
  let approx = phase + firstIdx * period;
  // Edge case: a beat landing at t≈0 produces no flux spike (it is already
  // inside the baseline window), so the grid's first *detected* beat can be
  // the second beat. If the preceding grid beat falls at the track start and
  // the opening contains real energy, that beat is the first one.
  const prevBeat = approx - period;
  if (prevBeat > -0.1 && prevBeat < 0.05) {
    let startPeak = 0;
    let globalPeak = 0;
    const headEnd = Math.min(slice.length, Math.floor(0.1 * sampleRate));
    for (let i = 0; i < slice.length; i++) {
      const a = Math.abs(slice[i]);
      if (a > globalPeak) globalPeak = a;
      if (i < headEnd && a > startPeak) startPeak = a;
    }
    if (globalPeak > 0 && startPeak > globalPeak * 0.12) approx = prevBeat;
  }
  const firstBeatSec = Math.round(refineOnset(slice, sampleRate, approx) * 1000) / 1000;

  return { bpm: Math.round(bpm * 10) / 10, firstBeatSec, strength: score };
}
