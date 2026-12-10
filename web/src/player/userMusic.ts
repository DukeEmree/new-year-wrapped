/**
 * User-song handling for browser video export: decode with WebAudio, detect
 * tempo/first beat (film/beat.ts), and cut a trimmed 16-bit WAV blob the film
 * can consume directly — the browser equivalent of pipeline/prep_music.py.
 * The song is only ever held in memory for the session; it is never sent
 * anywhere and never written to IndexedDB.
 */
import { analyzeTempo, downmixToMono, type BeatAnalysis } from "../film/beat";

export type DecodableBuffer = {
  sampleRate: number;
  numberOfChannels: number;
  length: number;
  getChannelData(channel: number): Float32Array;
};

export type DecodedSong = BeatAnalysis & {
  buffer: DecodableBuffer;
  durationSec: number;
};

/** Decode an audio file with WebAudio and detect its tempo + first beat. */
export async function decodeAndAnalyzeSong(file: Blob): Promise<DecodedSong> {
  const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) throw new Error("WebAudio is not available in this browser");
  const ctx = new Ctx();
  try {
    const bytes = await file.arrayBuffer();
    const buffer = await ctx.decodeAudioData(bytes);
    const channels: Float32Array[] = [];
    for (let c = 0; c < buffer.numberOfChannels; c++) channels.push(buffer.getChannelData(c));
    const mono = downmixToMono(channels);
    const analysis = analyzeTempo(mono, buffer.sampleRate);
    return { ...analysis, buffer, durationSec: buffer.duration };
  } finally {
    // Decoding is done; the buffer stays usable after the context closes.
    void ctx.close().catch(() => undefined);
  }
}

/** Interleave channel slices into a 16-bit PCM WAV ArrayBuffer. Pure + testable. */
export function encodePcm16Wav(channels: Float32Array[], sampleRate: number, startSample: number, frameCount: number): ArrayBuffer {
  const numChannels = Math.max(1, channels.length);
  const start = Math.max(0, Math.floor(startSample));
  const frames = Math.max(0, Math.min(frameCount, (channels[0]?.length ?? 0) - start));
  const dataSize = frames * numChannels * 2;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);
  const writeAscii = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i));
  };
  writeAscii(0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  writeAscii(8, "WAVE");
  writeAscii(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * numChannels * 2, true);
  view.setUint16(32, numChannels * 2, true);
  view.setUint16(34, 16, true);
  writeAscii(36, "data");
  view.setUint32(40, dataSize, true);
  let offset = 44;
  for (let i = 0; i < frames; i++) {
    for (let c = 0; c < numChannels; c++) {
      const sample = channels[c]?.[start + i] ?? 0;
      const clamped = Math.max(-1, Math.min(1, sample));
      view.setInt16(offset, Math.round(clamped * 32767), true);
      offset += 2;
    }
  }
  return buffer;
}

/**
 * Cut `durationSec` of audio starting at `startSec` (the detected first beat)
 * into a WAV blob — what the film consumes, mirroring prep_music.py's trim.
 */
export function encodeTrimmedWav(buffer: DecodableBuffer, startSec: number, durationSec: number): Blob {
  const channels: Float32Array[] = [];
  for (let c = 0; c < buffer.numberOfChannels; c++) channels.push(buffer.getChannelData(c));
  const startSample = Math.max(0, Math.floor(startSec * buffer.sampleRate));
  const frameCount = Math.floor(durationSec * buffer.sampleRate);
  return new Blob([encodePcm16Wav(channels, buffer.sampleRate, startSample, frameCount)], { type: "audio/wav" });
}
