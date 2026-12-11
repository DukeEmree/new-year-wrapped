// Typed message protocol between engine/client.ts (main thread) and
// engine/worker.ts (Pyodide worker). Every request carries an id so
// concurrent calls and their progress events can be routed.

import type { BuildConfig, BuildWarning, Candidates, PeopleCandidates, Progress, ScanResult } from "./types";

export type WorkerRequest =
  | { type: "init"; id: number; indexURL: string; wrappedZipURL: string }
  | { type: "addFiles"; id: number; files: File[] }
  | { type: "candidates"; id: number; cfg: { year: number; timezone: string } }
  | { type: "peopleCandidates"; id: number; cfg: Pick<BuildConfig, "year" | "timezone" | "me"> }
  | { type: "build"; id: number; cfg: BuildConfig }
  | { type: "reset"; id: number };

export type WorkerResponse =
  | { type: "ready"; id: number }
  | { type: "scan-result"; id: number; scan: ScanResult }
  | { type: "candidates-result"; id: number; candidates: Candidates }
  | { type: "people-candidates-result"; id: number; candidates: PeopleCandidates }
  | {
      type: "build-result";
      id: number;
      stats: unknown;
      warnings: BuildWarning[];
      /** Media bytes keyed by stats.json path; client wraps them in Blobs. */
      media: Record<string, Uint8Array>;
    }
  | { type: "progress"; id: number; progress: Progress }
  | { type: "error"; id: number; message: string };
