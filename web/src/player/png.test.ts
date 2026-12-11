import { describe, expect, test } from "bun:test";
import { SLIDES, type SlideDef } from "../slides/registry";
import { downloadAllAsZip, renderSlidePng, settledFrame, slidePngFilename, type StillRenderer } from "./png";

const fakeSlide = (id: string, seconds: number): SlideDef => {
  const def = SLIDES.find((s) => s.id === id) ?? SLIDES[0];
  return { ...def, id, durationInFrames: seconds * 30 };
};

describe("settledFrame / slidePngFilename", () => {
  test("settled frame is the final frame (what stills.mjs/export.mjs use)", () => {
    expect(settledFrame(fakeSlide("opening", 7))).toBe(209);
    expect(settledFrame(fakeSlide("coda-summary", 9))).toBe(269);
  });

  test("filename is wrapped-<theme>-<nn>-<slide-id>.png", () => {
    expect(slidePngFilename("notifications", 1, "opening")).toBe("wrapped-notifications-01-opening.png");
    expect(slidePngFilename("wrapped", 12, "wa-media")).toBe("wrapped-wrapped-12-wa-media.png");
  });
});

describe("renderSlidePng (injected renderer)", () => {
  test("renders the slide at 1080x1920 at its settled frame with stats/world props", async () => {
    let seen: Parameters<StillRenderer>[0] | null = null;
    const renderer: StillRenderer = async (args) => {
      seen = args;
      return { blob: async (o) => new Blob([JSON.stringify(o)], { type: "image/png" }) };
    };
    const slide = fakeSlide("opening", 7);
    const blob = await renderSlidePng({
      stats: SLIDES.length ? ({} as never) : ({} as never),
      world: "passport",
      slide,
      renderer,
    });
    expect(blob.type).toBe("image/png");
    expect(seen).not.toBeNull();
    const args = seen as unknown as Parameters<StillRenderer>[0];
    expect(args.frame).toBe(209);
    expect(args.composition.width).toBe(1080);
    expect(args.composition.height).toBe(1920);
    expect(args.composition.fps).toBe(30);
    expect(args.composition.durationInFrames).toBe(210);
    expect(args.composition.id).toBe("opening");
    expect(args.inputProps.world).toBe("passport");
  });

  test("downloadAllAsZip reports progress, names files, and collects failures", async () => {
    const slides = [fakeSlide("opening", 7), fakeSlide("broken", 7), fakeSlide("platforms", 7)];
    const renderer: StillRenderer = async (args) => {
      if (args.composition.id === "broken") throw new Error("cannot render");
      return { blob: async () => new Blob(["png-bytes"], { type: "image/png" }) };
    };
    const progress: Array<[number, number]> = [];
    const { blob, failures } = await downloadAllAsZip({
      stats: {} as never,
      world: "wrapped",
      slides,
      renderer,
      onProgress: (done, total) => progress.push([done, total]),
    });
    expect(failures).toEqual(["broken"]);
    expect(progress).toEqual([
      [1, 3],
      [2, 3],
      [3, 3],
    ]);
    expect(blob.type).toBe("application/zip");
    expect(blob.size).toBeGreaterThan(0);
  });

  test("renderSlidePng rejects when the signal aborts during blob finalization", async () => {
    const controller = new AbortController();
    const renderer: StillRenderer = async () => ({
      blob: async () => {
        controller.abort();
        return new Blob(["late png"], { type: "image/png" });
      },
    });
    await expect(
      renderSlidePng({ stats: {} as never, world: "notifications", slide: fakeSlide("opening", 7), signal: controller.signal, renderer }),
    ).rejects.toMatchObject({ name: "AbortError" });
  });

  test("downloadAllAsZip rejects when cancelled after the last slide rendered", async () => {
    const controller = new AbortController();
    const renderer: StillRenderer = async () => ({
      blob: async () => {
        controller.abort();
        return new Blob(["late png"], { type: "image/png" });
      },
    });
    await expect(
      downloadAllAsZip({ stats: {} as never, world: "notifications", slides: [fakeSlide("opening", 7)], signal: controller.signal, renderer }),
    ).rejects.toMatchObject({ name: "AbortError" });
  });

  test("downloadAllAsZip rejects with AbortError when cancelled", async () => {
    const controller = new AbortController();
    controller.abort();
    const renderer: StillRenderer = async () => ({ blob: async () => new Blob(["x"]) });
    await expect(
      downloadAllAsZip({ stats: {} as never, world: "wrapped", slides: [fakeSlide("opening", 7)], signal: controller.signal, renderer }),
    ).rejects.toMatchObject({ name: "AbortError" });
  });
});
