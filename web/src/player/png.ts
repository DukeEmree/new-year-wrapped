/**
 * Client-side PNG export for slides, via @remotion/web-renderer
 * (`renderStillOnWeb`, pinned to the same 4.0.548 as the other @remotion
 * packages and loaded lazily so it stays out of the initial bundle).
 *
 * "Settled" frame: the final frame of the slide (`durationInFrames - 1`) —
 * exactly the frame web/scripts/stills.mjs and export.mjs render for PNG
 * stills. Media (stickers) resolve through the same blob-URL registry the
 * player uses (slides/media.ts), so stickers render in the PNG.
 */
import { FPS, HEIGHT, WIDTH, type SlideDef } from "../slides/registry";
import type { Stats } from "../stats";
import type { World } from "../slides/world";

export type StillRenderArgs = {
  composition: {
    component: SlideDef["Component"];
    id: string;
    width: number;
    height: number;
    fps: number;
    durationInFrames: number;
  };
  frame: number;
  inputProps: { stats: Stats; world: World };
  signal?: AbortSignal;
};

export type StillRenderResult = {
  blob(options?: { format?: "png" | "jpeg" | "webp"; quality?: number }): Promise<Blob>;
};

export type StillRenderer = (args: StillRenderArgs) => Promise<StillRenderResult>;

async function defaultRenderer(args: StillRenderArgs): Promise<StillRenderResult> {
  const { renderStillOnWeb } = await import("@remotion/web-renderer");
  return renderStillOnWeb(args as unknown as Parameters<typeof renderStillOnWeb>[0]) as Promise<StillRenderResult>;
}

/** The frame PNG stills are rendered at: the slide's final (settled) frame. */
export function settledFrame(slide: SlideDef): number {
  return slide.durationInFrames - 1;
}

/** `wrapped-<theme>-<nn>-<slide-id>.png` with a zero-padded 1-based number. */
export function slidePngFilename(theme: World, indexOneBased: number, slideId: string): string {
  return `wrapped-${theme}-${String(indexOneBased).padStart(2, "0")}-${slideId}.png`;
}

export async function renderSlidePng(opts: {
  stats: Stats;
  world: World;
  slide: SlideDef;
  signal?: AbortSignal;
  renderer?: StillRenderer;
}): Promise<Blob> {
  const renderer = opts.renderer ?? defaultRenderer;
  if (!opts.renderer) {
    // Slides must not fall back to a system font in the still. The fonts
    // module registers the bundled faces at import (the app already loads
    // it); await it here, but never fail a render over font loading.
    try {
      const { fontsReady } = await import("../fonts");
      await fontsReady;
    } catch {
      // best-effort only
    }
  }
  const result = await renderer({
    composition: {
      component: opts.slide.Component,
      id: opts.slide.id,
      width: WIDTH,
      height: HEIGHT,
      fps: FPS,
      durationInFrames: opts.slide.durationInFrames,
    },
    frame: settledFrame(opts.slide),
    inputProps: { stats: opts.stats, world: opts.world },
    signal: opts.signal,
  });
  const blob = await result.blob({ format: "png" });
  // A cancel landing during render/blob finalization must not produce a file,
  // even when the underlying renderer ignores the signal and resolves.
  if (opts.signal?.aborted) throw new DOMException("PNG download cancelled", "AbortError");
  return blob;
}

export type DownloadAllResult = {
  blob: Blob;
  /** Slide ids whose PNG render failed (the ZIP still contains the rest). */
  failures: string[];
};

function abortError(): Error {
  return new DOMException("PNG download cancelled", "AbortError");
}

/**
 * Render every given slide (already filtered to one theme, in play order)
 * into a single ZIP. Progress is reported after each slide; cancelling via
 * `signal` rejects with an AbortError and produces no ZIP.
 */
export async function downloadAllAsZip(opts: {
  stats: Stats;
  world: World;
  slides: SlideDef[];
  signal?: AbortSignal;
  onProgress?: (done: number, total: number) => void;
  renderer?: StillRenderer;
}): Promise<DownloadAllResult> {
  const { BlobReader, BlobWriter, ZipWriter } = await import("@zip.js/zip.js");
  const writer = new ZipWriter(new BlobWriter("application/zip"), { bufferedWrite: true });
  const failures: string[] = [];
  for (let i = 0; i < opts.slides.length; i++) {
    if (opts.signal?.aborted) {
      await writer.close().catch(() => undefined);
      throw abortError();
    }
    const slide = opts.slides[i];
    try {
      const blob = await renderSlidePng({ stats: opts.stats, world: opts.world, slide, signal: opts.signal, renderer: opts.renderer });
      await writer.add(slidePngFilename(opts.world, i + 1, slide.id), new BlobReader(blob));
    } catch (err) {
      if (opts.signal?.aborted || (err instanceof Error && err.name === "AbortError")) throw abortError();
      failures.push(slide.id);
    }
    opts.onProgress?.(i + 1, opts.slides.length);
  }
  if (opts.signal?.aborted) {
    await writer.close().catch(() => undefined);
    throw abortError();
  }
  const blob = await writer.close();
  if (opts.signal?.aborted) throw abortError();
  return { blob, failures };
}

/** Trigger a browser download for a blob under the given filename. */
export function saveBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
