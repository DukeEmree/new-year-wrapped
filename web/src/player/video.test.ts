import { describe, expect, test } from "bun:test";
import { SLIDES } from "../slides/registry";
import { BPM, FAST, FILM, TEASER, filmDuration, withBpm } from "../film/config";
import { Film } from "../film/Film";
import { TeaserFilm } from "../film/Teaser";
import {
  computeFilmPlan,
  detectVideoOutput,
  filmFilename,
  isValidFilmTiming,
  looksMobile,
  musicTrimFramesForFirstBeat,
  parseDefaultTrack,
  renderFilmVideo,
  renderSlideVideo,
  slideVideoFilename,
  type CanRenderFn,
  type RenderFilmFn,
  type RenderSlideVideoFn,
} from "./video";
import { encodePcm16Wav, encodeTrimmedWav } from "./userMusic";

const demoLikeStats = (): never =>
  ({
    year: 2026,
    overall: {
      totals: { messages: 100, interactions: 5 },
      hours: new Array(24).fill(1),
      platforms: [{ name: "whatsapp", messages: 90, interactions: 3 }],
      top_people: [],
    },
    whatsapp: null,
    instagram: null,
    reddit: null,
    youtube: null,
    google: null,
    steam: null,
    github: null,
  }) as never;

describe("detectVideoOutput (injected canRender)", () => {
  test("prefers MP4/H.264/AAC when everything encodes", async () => {
    const calls: unknown[] = [];
    const canRender: CanRenderFn = async (args) => {
      calls.push(args);
      return { canRender: true, resolvedAudioCodec: args.audioCodec };
    };
    const pick = await detectVideoOutput({ hasAudio: true, draft: true, canRender });
    expect(pick).toEqual({ container: "mp4", videoCodec: "h264", audioCodec: "aac", extension: "mp4" });
    expect(calls).toHaveLength(1);
  });

  test("falls back to WebM/VP9/Opus when H.264 is missing (headless Chromium case)", async () => {
    const canRender: CanRenderFn = async (args) => ({
      canRender: args.container === "webm",
      resolvedAudioCodec: args.audioCodec,
    });
    const pick = await detectVideoOutput({ hasAudio: true, draft: false, canRender });
    expect(pick?.container).toBe("webm");
    expect(pick?.videoCodec).toBe("vp9");
    expect(pick?.extension).toBe("webm");
  });

  test("silent films probe without audio and return a null audio codec", async () => {
    const canRender: CanRenderFn = async (args) => {
      expect(args.muted).toBe(true);
      expect(args.audioCodec).toBeNull();
      return { canRender: args.videoCodec === "h264" };
    };
    const pick = await detectVideoOutput({ hasAudio: false, draft: true, canRender });
    expect(pick?.audioCodec).toBeNull();
    expect(pick?.extension).toBe("mp4");
  });

  test("uses the renderer's resolved audio codec (e.g. AAC fell back to MP3)", async () => {
    const canRender: CanRenderFn = async (args) => ({
      canRender: args.container === "mp4" && args.videoCodec === "h264",
      resolvedAudioCodec: "mp3",
    });
    const pick = await detectVideoOutput({ hasAudio: true, draft: true, canRender });
    expect(pick?.audioCodec).toBe("mp3");
  });

  test("returns null when nothing can encode", async () => {
    const pick = await detectVideoOutput({ hasAudio: true, draft: true, canRender: async () => ({ canRender: false }) });
    expect(pick).toBeNull();
  });

  test("survives a throwing probe", async () => {
    const canRender: CanRenderFn = async (args) => {
      if (args.container === "mp4") throw new Error("no WebCodecs");
      return { canRender: true, resolvedAudioCodec: "opus" };
    };
    const pick = await detectVideoOutput({ hasAudio: true, draft: true, canRender });
    expect(pick?.container).toBe("webm");
  });
});

describe("isValidFilmTiming", () => {
  test("accepts in-range BPM and a non-negative first beat", () => {
    expect(isValidFilmTiming(120, 0.37)).toBe(true);
    expect(isValidFilmTiming(40, 0)).toBe(true);
    expect(isValidFilmTiming(240, 10)).toBe(true);
  });

  test("rejects out-of-range BPM, negative first beat and non-finite values", () => {
    expect(isValidFilmTiming(1e20, 1)).toBe(false);
    expect(isValidFilmTiming(39, 0)).toBe(false);
    expect(isValidFilmTiming(241, 0)).toBe(false);
    expect(isValidFilmTiming(120, -0.5)).toBe(false);
    expect(isValidFilmTiming(Number.NaN, 0)).toBe(false);
    expect(isValidFilmTiming(120, Number.NaN)).toBe(false);
    expect(isValidFilmTiming(Number.POSITIVE_INFINITY, 0)).toBe(false);
    expect(isValidFilmTiming(120, Number.POSITIVE_INFINITY)).toBe(false);
    expect(isValidFilmTiming(1e6, 0)).toBe(false);
  });
});

describe("looksMobile", () => {
  test("phone UAs are mobile", () => {
    expect(looksMobile({ userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0) AppleWebKit" })).toBe(true);
    expect(looksMobile({ userAgent: "Mozilla/5.0 (Linux; Android 14; Pixel 8)" })).toBe(true);
  });

  test("desktop Chrome UA is not mobile, even with a coarse pointer at phone width", () => {
    expect(
      looksMobile({
        userAgent: "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/120 Safari/537.36",
        coarsePointer: false,
        width: 1280,
        height: 900,
      }),
    ).toBe(false);
  });

  test("small coarse-pointer screens count as mobile; large ones do not", () => {
    expect(looksMobile({ userAgent: "Desktop", coarsePointer: true, width: 390, height: 844 })).toBe(true);
    expect(looksMobile({ userAgent: "Desktop", coarsePointer: true, width: 1920, height: 1080 })).toBe(false);
  });
});

describe("filmFilename / computeFilmPlan", () => {
  test("filename shapes", () => {
    expect(filmFilename("notifications", "normal", false, "mp4")).toBe("wrapped-notifications-film.mp4");
    expect(filmFilename("wrapped", "fast", true, "mp4")).toBe("wrapped-wrapped-film-fast-draft.mp4");
    expect(filmFilename("passport", "fast", false, "webm")).toBe("wrapped-passport-film-fast.webm");
  });

  test("plan duration follows the runtime bpm and matches config math", () => {
    const stats = demoLikeStats();
    const ids = SLIDES.filter((s) => s.available(stats) && s.shows("notifications")).map((s) => s.id);
    const plan120 = computeFilmPlan(stats, "notifications", "fast", 120);
    expect(plan120.ids).toEqual(ids);
    expect(plan120.durationInFrames).toBe(filmDuration(ids, FAST));
    const plan96 = computeFilmPlan(stats, "notifications", "fast", 96);
    expect(plan96.durationInFrames).toBe(filmDuration(ids, withBpm(FAST, 96)));
    expect(plan96.durationInFrames).toBeGreaterThan(plan120.durationInFrames);
    expect(plan120.profile.bpm).toBe(120);
    expect(BPM).toBe(120);
    expect(FILM.bpm).toBe(120);
  });

  test("teaser plan duration is TEASER.frames + filmDuration(ids, profile, true, false) (teaserFilmMetadata)", () => {
    const stats = demoLikeStats();
    for (const profileId of ["normal", "fast"] as const) {
      const ids = SLIDES.filter((s) => s.available(stats) && s.shows("notifications")).map((s) => s.id);
      const plan = computeFilmPlan(stats, "notifications", profileId, 120, true);
      const profile = withBpm(profileId === "fast" ? FAST : FILM, 120);
      expect(plan.durationInFrames).toBe(TEASER.frames + filmDuration(ids, profile, true, false));
      expect(plan.durationSec).toBe(plan.durationInFrames / 30);
      expect(plan.teaser).toBe(true);
      // The non-teaser plan keeps its intro bookend (no teaser field).
      expect(computeFilmPlan(stats, "notifications", profileId, 120).teaser).toBeUndefined();
    }
    // TEASER.frames is 84 (2.8s at 30fps) — the CLI teaser intro length.
    expect(TEASER.frames).toBe(84);
  });

  test("teaser filename shapes", () => {
    expect(filmFilename("notifications", "normal", false, "mp4", true)).toBe("wrapped-notifications-film-teaser.mp4");
    expect(filmFilename("notifications", "fast", true, "webm", true)).toBe("wrapped-notifications-film-teaser-fast-draft.webm");
    expect(filmFilename("notifications", "fast", true, "mp4")).toBe("wrapped-notifications-film-fast-draft.mp4");
  });
});

describe("renderFilmVideo (injected renderer)", () => {
  test("passes composition, scale, codecs and input props through", async () => {
    let seen: Parameters<RenderFilmFn>[0] | null = null;
    const renderer: RenderFilmFn = async (args) => {
      seen = args;
      args.onProgress?.({ progress: 0.5 });
      return { getBlob: async () => new Blob(["video"], { type: "video/mp4" }) };
    };
    const progress: number[] = [];
    const { blob, pick } = await renderFilmVideo({
      stats: demoLikeStats(),
      world: "wrapped",
      profile: "fast",
      draft: true,
      bpm: 128,
      hasAudio: true,
      musicSrc: "blob:episode-1",
      pick: { container: "mp4", videoCodec: "h264", audioCodec: "aac", extension: "mp4" },
      onProgress: (p) => progress.push(p),
      renderer,
    });
    expect(blob.type).toBe("video/mp4");
    expect(pick).toEqual({ container: "mp4", videoCodec: "h264", audioCodec: "aac", extension: "mp4" });
    expect(progress).toEqual([0.5]);
    const args = seen as unknown as Parameters<RenderFilmFn>[0];
    expect(args.composition.width).toBe(1080);
    expect(args.composition.height).toBe(1920);
    expect(args.composition.id).toBe("wrapped-film-fast");
    expect(args.scale).toBe(0.5);
    expect(args.container).toBe("mp4");
    expect(args.inputProps.bpm).toBe(128);
    expect(args.inputProps.musicSrc).toBe("blob:episode-1");
    expect(args.inputProps.music).toBe(true);
    expect(Array.isArray(args.inputProps.ids)).toBe(true);
  });

  test("hasAudio with a silent pick re-derives an audio pick instead of rendering mute", async () => {
    let seen: Parameters<RenderFilmFn>[0] | null = null;
    const renderer: RenderFilmFn = async (args) => {
      seen = args;
      return { getBlob: async () => new Blob(["v"]) };
    };
    const canRender: CanRenderFn = async (args) => ({ canRender: true, resolvedAudioCodec: args.audioCodec });
    await renderFilmVideo({
      stats: demoLikeStats(),
      world: "notifications",
      profile: "normal",
      draft: true,
      bpm: BPM,
      hasAudio: true,
      // Stale silent probe (music was "none" when it ran).
      pick: { container: "mp4", videoCodec: "h264", audioCodec: null, extension: "mp4" },
      canRender,
      renderer,
    });
    const args = seen as unknown as Parameters<RenderFilmFn>[0];
    expect(args.inputProps.music).toBe(true);
    expect(args.audioCodec).toBe("aac");
  });

  test("musicTrimFrames reaches the Film input props (default-track firstBeat path)", async () => {
    let seen: Parameters<RenderFilmFn>[0] | null = null;
    const renderer: RenderFilmFn = async (args) => {
      seen = args;
      return { getBlob: async () => new Blob(["v"]) };
    };
    // 1.5 s first beat at 30 fps -> 45 frames of trim.
    expect(musicTrimFramesForFirstBeat(1.5)).toBe(45);
    expect(musicTrimFramesForFirstBeat(0)).toBe(0);
    await renderFilmVideo({
      stats: demoLikeStats(),
      world: "notifications",
      profile: "normal",
      draft: true,
      bpm: 120,
      hasAudio: true,
      musicSrc: "https://example.invalid/default.m4a",
      musicTrimFrames: musicTrimFramesForFirstBeat(1.5),
      pick: { container: "mp4", videoCodec: "h264", audioCodec: "aac", extension: "mp4" },
      renderer,
    });
    const args = seen as unknown as Parameters<RenderFilmFn>[0];
    expect(args.inputProps.musicTrimFrames).toBe(45);
    expect(args.inputProps.musicSrc).toBe("https://example.invalid/default.m4a");
  });

  test("returns the effective pick so the filename matches the rendered container", async () => {
    let seen: Parameters<RenderFilmFn>[0] | null = null;
    const renderer: RenderFilmFn = async (args) => {
      seen = args;
      return { getBlob: async () => new Blob(["v"], { type: "video/webm" }) };
    };
    // H.264 encodes but no MP4 audio codec does; WebM/Opus works.
    const canRender: CanRenderFn = async (args) => ({
      canRender: args.container === "webm" || (args.videoCodec === "h264" && args.audioCodec === null),
      resolvedAudioCodec: args.audioCodec,
    });
    const result = await renderFilmVideo({
      stats: demoLikeStats(),
      world: "notifications",
      profile: "normal",
      draft: true,
      bpm: BPM,
      hasAudio: true,
      // Silent probe picked mp4/h264; the audio re-derive must surface webm.
      pick: { container: "mp4", videoCodec: "h264", audioCodec: null, extension: "mp4" },
      canRender,
      renderer,
    });
    const args = seen as unknown as Parameters<RenderFilmFn>[0];
    expect(args.container).toBe("webm");
    expect(result.pick.container).toBe("webm");
    expect(result.pick.extension).toBe("webm");
    expect(filmFilename("notifications", "normal", true, result.pick.extension)).toBe("wrapped-notifications-film-draft.webm");
  });

  test("hasAudio with no encodable audio pick throws instead of rendering mute", async () => {
    let rendererCalled = false;
    const renderer: RenderFilmFn = async () => {
      rendererCalled = true;
      return { getBlob: async () => new Blob(["v"]) };
    };
    await expect(
      renderFilmVideo({
        stats: demoLikeStats(),
        world: "notifications",
        profile: "normal",
        draft: true,
        bpm: BPM,
        hasAudio: true,
        pick: { container: "mp4", videoCodec: "h264", audioCodec: null, extension: "mp4" },
        canRender: async () => ({ canRender: false }),
        renderer,
      }),
    ).rejects.toThrow(/audio/i);
    expect(rendererCalled).toBe(false);
  });

  test("silent render sends music=false and a null audio codec", async () => {
    let seen: Parameters<RenderFilmFn>[0] | null = null;
    const renderer: RenderFilmFn = async (args) => {
      seen = args;
      return { getBlob: async () => new Blob(["v"]) };
    };
    await renderFilmVideo({
      stats: demoLikeStats(),
      world: "notifications",
      profile: "normal",
      draft: false,
      bpm: BPM,
      hasAudio: false,
      pick: { container: "webm", videoCodec: "vp9", audioCodec: null, extension: "webm" },
      renderer,
    });
    const args = seen as unknown as Parameters<RenderFilmFn>[0];
    expect(args.inputProps.music).toBe(false);
    expect(args.audioCodec).toBeNull();
    expect(args.scale).toBe(1);
  });

  test("teaser renders TeaserFilm with teaser duration and CLI-style id", async () => {
    let seen: Parameters<RenderFilmFn>[0] | null = null;
    const renderer: RenderFilmFn = async (args) => {
      seen = args;
      return { getBlob: async () => new Blob(["v"]) };
    };
    await renderFilmVideo({
      stats: demoLikeStats(),
      world: "notifications",
      profile: "fast",
      teaser: true,
      draft: true,
      bpm: 120,
      hasAudio: true,
      musicSrc: "blob:episode-1",
      pick: { container: "mp4", videoCodec: "h264", audioCodec: "aac", extension: "mp4" },
      renderer,
    });
    const args = seen as unknown as Parameters<RenderFilmFn>[0];
    expect(args.composition.component).toBe(TeaserFilm);
    expect(args.composition.id).toBe("notifications-film-teaser-fast");
    const ids = SLIDES.filter((s) => s.available(demoLikeStats()) && s.shows("notifications")).map((s) => s.id);
    expect(args.composition.durationInFrames).toBe(TEASER.frames + filmDuration(ids, withBpm(FAST, 120), true, false));
    expect(args.inputProps.music).toBe(true);
    expect(args.inputProps.musicSrc).toBe("blob:episode-1");
  });

  test("teaser with no film music still gets an audio track for the sfx", async () => {
    let seen: Parameters<RenderFilmFn>[0] | null = null;
    const renderer: RenderFilmFn = async (args) => {
      seen = args;
      return { getBlob: async () => new Blob(["v"]) };
    };
    const canRender: CanRenderFn = async (args) => ({ canRender: true, resolvedAudioCodec: args.audioCodec });
    const result = await renderFilmVideo({
      stats: demoLikeStats(),
      world: "notifications",
      profile: "normal",
      teaser: true,
      draft: true,
      bpm: BPM,
      hasAudio: false,
      // Silent probe from before the teaser toggle was switched on.
      pick: { container: "mp4", videoCodec: "h264", audioCodec: null, extension: "mp4" },
      canRender,
      renderer,
    });
    const args = seen as unknown as Parameters<RenderFilmFn>[0];
    expect(args.composition.component).toBe(TeaserFilm);
    // Film music stays off; only the teaser sfx need the audio track.
    expect(args.inputProps.music).toBe(false);
    expect(args.audioCodec).toBe("aac");
    expect(result.pick.audioCodec).toBe("aac");
  });

  test("without teaser the Film component and duration are unchanged", async () => {
    let seen: Parameters<RenderFilmFn>[0] | null = null;
    const renderer: RenderFilmFn = async (args) => {
      seen = args;
      return { getBlob: async () => new Blob(["v"]) };
    };
    await renderFilmVideo({
      stats: demoLikeStats(),
      world: "wrapped",
      profile: "normal",
      draft: false,
      bpm: BPM,
      hasAudio: false,
      pick: { container: "mp4", videoCodec: "h264", audioCodec: null, extension: "mp4" },
      renderer,
    });
    const args = seen as unknown as Parameters<RenderFilmFn>[0];
    expect(args.composition.component).toBe(Film);
    expect(args.composition.id).toBe("wrapped-film");
  });
});

describe("renderSlideVideo (injected renderer)", () => {
  test("filename shape matches the PNG naming with the effective extension", () => {
    expect(slideVideoFilename("notifications", 7, "wa-media", "mp4")).toBe("wrapped-notifications-07-wa-media.mp4");
    expect(slideVideoFilename("wrapped", 1, "opening", "webm")).toBe("wrapped-wrapped-01-opening.webm");
  });

  test("renders the slide silently at 1080x1920 full duration with PNG props", async () => {
    let seen: Parameters<RenderSlideVideoFn>[0] | null = null;
    const progress: number[] = [];
    const renderer: RenderSlideVideoFn = async (args) => {
      seen = args;
      args.onProgress?.({ progress: 0.25 });
      return { getBlob: async () => new Blob(["slide-video"], { type: "video/mp4" }) };
    };
    const slide = SLIDES.find((s) => s.id === "opening")!;
    const stats = demoLikeStats();
    const { blob, pick } = await renderSlideVideo({
      stats,
      world: "passport",
      slide,
      pick: { container: "mp4", videoCodec: "h264", audioCodec: "aac", extension: "mp4" },
      onProgress: (p) => progress.push(p),
      renderer,
    });
    expect(blob.type).toBe("video/mp4");
    expect(progress).toEqual([0.25]);
    const args = seen as unknown as Parameters<RenderSlideVideoFn>[0];
    expect(args.composition.component).toBe(slide.Component);
    expect(args.composition.id).toBe(slide.id);
    expect(args.composition.width).toBe(1080);
    expect(args.composition.height).toBe(1920);
    expect(args.composition.fps).toBe(30);
    expect(args.composition.durationInFrames).toBe(slide.durationInFrames);
    expect(args.scale).toBe(1);
    // Silent even though the passed pick carried an audio codec.
    expect(args.audioCodec).toBeNull();
    expect(args.inputProps).toEqual({ stats, world: "passport" });
    expect(pick.container).toBe("mp4");
  });

  test("probes a silent output when no pick is passed", async () => {
    const canRender: CanRenderFn = async (args) => ({
      canRender: args.container === "webm" && args.audioCodec === null,
      resolvedAudioCodec: args.audioCodec,
    });
    const renderer: RenderSlideVideoFn = async () => ({ getBlob: async () => new Blob(["v"], { type: "video/webm" }) });
    const slide = SLIDES.find((s) => s.id === "opening")!;
    const { pick } = await renderSlideVideo({ stats: demoLikeStats(), world: "notifications", slide, renderer, canRender });
    expect(pick).toEqual({ container: "webm", videoCodec: "vp9", audioCodec: null, extension: "webm" });
    expect(slideVideoFilename("notifications", 1, slide.id, pick.extension)).toContain(".webm");
  });

  test("throws when no silent output can encode", async () => {
    const renderer: RenderSlideVideoFn = async () => ({ getBlob: async () => new Blob(["v"]) });
    const slide = SLIDES.find((s) => s.id === "opening")!;
    await expect(
      renderSlideVideo({ stats: demoLikeStats(), world: "notifications", slide, renderer, canRender: async () => ({ canRender: false }) }),
    ).rejects.toThrow(/encodable/i);
  });
});

describe("parseDefaultTrack", () => {
  test("accepts the generated metadata shape", () => {
    const track = parseDefaultTrack({
      file: "default.m4a",
      bpm: 120,
      firstBeat: 0,
      durationSec: 240,
      license: "CC0-1.0",
      author: "Generated by wrapped (web/scripts/default-music.mjs)",
    });
    expect(track.file).toBe("default.m4a");
    expect(track.bpm).toBe(120);
    expect(track.firstBeat).toBe(0);
    expect(track.durationSec).toBe(240);
  });

  test("rejects traversal, absolute URLs and out-of-range numbers", () => {
    const base = { file: "default.m4a", bpm: 120, firstBeat: 0, durationSec: 240 };
    expect(() => parseDefaultTrack({ ...base, file: "../secret.wav" })).toThrow();
    expect(() => parseDefaultTrack({ ...base, file: "/etc/passwd" })).toThrow();
    expect(() => parseDefaultTrack({ ...base, file: "https://evil.example/x.mp3" })).toThrow();
    expect(() => parseDefaultTrack({ ...base, bpm: 0 })).toThrow();
    expect(() => parseDefaultTrack({ ...base, bpm: 999 })).toThrow();
    expect(() => parseDefaultTrack({ ...base, firstBeat: -1 })).toThrow();
    expect(() => parseDefaultTrack(null)).toThrow();
    expect(() => parseDefaultTrack("nope")).toThrow();
  });
});

describe("encodePcm16Wav / encodeTrimmedWav", () => {
  test("writes a valid WAV header and interleaved samples", () => {
    const left = new Float32Array([0, 0.5, -0.5, 1]);
    const right = new Float32Array([1, -1, 0.25, 0]);
    const wav = encodePcm16Wav([left, right], 44100, 0, 4);
    const view = new DataView(wav);
    const text = (off: number, len: number) => String.fromCharCode(...new Uint8Array(wav, off, len));
    expect(text(0, 4)).toBe("RIFF");
    expect(text(8, 4)).toBe("WAVE");
    expect(view.getUint32(24, true)).toBe(44100);
    expect(view.getUint16(22, true)).toBe(2);
    expect(view.getUint32(40, true)).toBe(4 * 2 * 2);
    expect(view.getInt16(44, true)).toBe(0);
    expect(view.getInt16(46, true)).toBe(32767);
    expect(view.getInt16(48, true)).toBe(Math.round(0.5 * 32767));
    expect(view.getInt16(50, true)).toBe(-32767);
  });

  test("trim starts at the requested sample and clamps at the end", async () => {
    const channels = [new Float32Array([9, 9, 0.25, -0.25, 9]), new Float32Array([9, 9, -0.25, 0.25, 9])];
    const fakeBuffer = {
      sampleRate: 10,
      numberOfChannels: 2,
      length: 5,
      getChannelData: (c: number) => channels[c],
    };
    const blob = encodeTrimmedWav(fakeBuffer as never, 0.2, 100);
    const buf = await blob.arrayBuffer();
    const view = new DataView(buf);
    // 10 Hz: start at sample 2, only 3 frames remain of the 5-sample buffer.
    expect(view.getUint32(40, true)).toBe(3 * 2 * 2);
    expect(view.getInt16(44, true)).toBe(Math.round(0.25 * 32767));
    expect(blob.type).toBe("audio/wav");
  });
});
