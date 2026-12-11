// Main-thread Engine client: owns the Pyodide worker, routes typed
// requests/responses by id, forwards progress, and turns worker errors
// into rejected promises carrying the Python-side message.
//
// URLs for the self-hosted runtime are resolved against the page URL from
// Vite's BASE_URL, so the site works when served under a subpath such as
// /new-year-wrapped/ on GitHub Pages (vite.config.ts currently uses base "./").

import type { WorkerRequest, WorkerResponse } from "./protocol";
import type { BuildConfig, BuildResult, Candidates, Engine, PeopleCandidates, Progress, ScanResult } from "./types";
import { normalizeBuildWarnings } from "./warnings";

type Pending<T> = {
  resolve: (value: T) => void;
  reject: (err: Error) => void;
  onProgress?: (p: Progress) => void;
};

function mediaMime(path: string): string {
  const lower = path.toLowerCase();
  if (lower.endsWith(".webp")) return "image/webp";
  if (lower.endsWith(".png")) return "image/png";
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
  if (lower.endsWith(".gif")) return "image/gif";
  return "application/octet-stream";
}

class BrowserEngine implements Engine {
  private worker: Worker | null = null;
  private seq = 0;
  private pending = new Map<number, Pending<unknown>>();
  private initPromise: Promise<void> | null = null;
  private ready = false;
  private initCallbacks: Array<(p: Progress) => void> = [];

  private runtimeURLs(): { indexURL: string; wrappedZipURL: string } {
    const base = import.meta.env.BASE_URL || "./";
    const withSlash = base.endsWith("/") ? base : `${base}/`;
    return {
      indexURL: new URL(`${withSlash}pyodide/`, document.baseURI).href,
      wrappedZipURL: new URL(`${withSlash}py/wrapped.zip`, document.baseURI).href,
    };
  }

  private ensureWorker(): Worker {
    if (this.worker) return this.worker;
    const worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = (event: MessageEvent<WorkerResponse>) => this.onMessage(event.data);
    worker.onerror = (event) => {
      this.rejectAll(new Error(event.message || "Pyodide worker crashed"));
    };
    this.worker = worker;
    return worker;
  }

  private rejectAll(err: Error) {
    for (const pending of this.pending.values()) pending.reject(err);
    this.pending.clear();
    this.initPromise = null;
    this.ready = false;
    this.initCallbacks = [];
  }

  private onMessage(msg: WorkerResponse) {
    const pending = this.pending.get(msg.id);
    if (msg.type === "progress") {
      pending?.onProgress?.(msg.progress);
      return;
    }
    if (!pending) return;
    this.pending.delete(msg.id);
    if (msg.type === "error") {
      pending.reject(new Error(msg.message));
      return;
    }
    pending.resolve(msg);
  }

  private call<T>(build: (id: number) => WorkerRequest, onProgress?: (p: Progress) => void): Promise<T> {
    const worker = this.ensureWorker();
    const id = ++this.seq;
    return new Promise<T>((resolve, reject) => {
      this.pending.set(id, {
        resolve: resolve as (value: unknown) => void,
        reject,
        onProgress,
      });
      worker.postMessage(build(id));
    });
  }

  async init(onProgress?: (p: Progress) => void): Promise<void> {
    if (this.ready) {
      onProgress?.({ stage: "runtime", fraction: 1 });
      return;
    }
    if (onProgress) this.initCallbacks.push(onProgress);
    if (this.initPromise) return this.initPromise;
    const fanOut = (p: Progress) => {
      for (const cb of this.initCallbacks) cb(p);
    };
    this.initPromise = (async () => {
      const { indexURL, wrappedZipURL } = this.runtimeURLs();
      await this.call<WorkerResponse>(
        (id) => ({ type: "init", id, indexURL, wrappedZipURL }),
        fanOut,
      );
      this.ready = true;
      this.initCallbacks = [];
    })().catch((err: unknown) => {
      this.initPromise = null;
      this.initCallbacks = [];
      throw err instanceof Error ? err : new Error(String(err));
    });
    return this.initPromise;
  }

  async addFiles(files: File[], onProgress?: (p: Progress) => void): Promise<ScanResult> {
    await this.init(onProgress);
    const res = await this.call<Extract<WorkerResponse, { type: "scan-result" }>>(
      (id) => ({ type: "addFiles", id, files }),
      onProgress,
    );
    return res.scan;
  }

  async candidates(cfg: Pick<BuildConfig, "year" | "timezone">): Promise<Candidates> {
    await this.init();
    const res = await this.call<Extract<WorkerResponse, { type: "candidates-result" }>>((id) => ({
      type: "candidates",
      id,
      cfg: { year: cfg.year, timezone: cfg.timezone },
    }));
    return res.candidates;
  }

  async peopleCandidates(cfg: Pick<BuildConfig, "year" | "timezone" | "me">): Promise<PeopleCandidates> {
    await this.init();
    const res = await this.call<Extract<WorkerResponse, { type: "people-candidates-result" }>>((id) => ({
      type: "peopleCandidates",
      id,
      cfg: { year: cfg.year, timezone: cfg.timezone, me: cfg.me },
    }));
    return res.candidates;
  }

  async build(cfg: BuildConfig, onProgress?: (p: Progress) => void): Promise<BuildResult> {
    await this.init(onProgress);
    const res = await this.call<Extract<WorkerResponse, { type: "build-result" }>>(
      (id) => ({ type: "build", id, cfg }),
      onProgress,
    );
    const media: Record<string, Blob> = {};
    for (const [pathKey, bytes] of Object.entries(res.media)) {
      media[pathKey] = new Blob([bytes.slice()], { type: mediaMime(pathKey) });
    }
    return {
      stats: res.stats as BuildResult["stats"],
      warnings: normalizeBuildWarnings(res.warnings),
      media,
    };
  }

  /**
   * Soft reset: ask the worker to drop the virtual /data tree and all mount
   * state, keeping the loaded Pyodide runtime (no re-download). The worker
   * serializes requests FIFO, so a reset issued while init() is in flight
   * lands after it; awaiting initPromise here first makes that ordering
   * explicit on the client too. When init failed, nothing file-bearing was
   * ever loaded, so there is nothing to drop.
   */
  async reset(): Promise<void> {
    if (!this.worker) return;
    if (this.initPromise) {
      try {
        await this.initPromise;
      } catch {
        return;
      }
    }
    if (!this.worker || !this.ready) return;
    await this.call<WorkerResponse>((id) => ({ type: "reset", id }));
  }
}

export function createEngine(): Engine {
  return new BrowserEngine();
}
