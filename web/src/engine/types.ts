// Shared contract between the browser engine (Pyodide worker), the Python entry
// module (pipeline/wrapped/web.py) and the UI. Changing a shape here is a
// cross-lane change: update all three sides together.

import type { Stats } from "../stats";

/** Platforms the browser builder supports. */
export type Platform = "whatsapp" | "instagram" | "reddit" | "google" | "steam" | "github";

export type PlatformStatus = "ready" | "partial" | "missing";

/** Privacy-safe summary of what was uploaded: counts and formats only, never names or content. */
export type ScanResult = {
  platforms: Record<Platform, { status: PlatformStatus; detail: Record<string, number | string | boolean | null> }>;
  /** Uploaded files that could not be assigned to any platform (file names only, shown to the user locally). */
  unrecognized: string[];
  /**
   * Files that were recognized but cannot be used, each with a reason
   * (currently only encrypted ZIP archives). Optional for older producers;
   * the worker always sends it (possibly empty).
   */
  rejected?: { name: string; reason: "encrypted-zip" }[];
  /** Structured notes about the uploaded files (currently only a replaced GitHub archive). Optional for older producers. */
  notes?: ScanNote[];
};

/** One structured scan note (rendered localized by the UI). */
export type ScanNote = {
  code: "github-replaced";
  /** The archive now in use. */
  name: string;
  /** The archive it replaced. */
  previous: string;
};

/** Candidate "me" identities detected in the exports. Real names: shown to the local user only, never logged or sent anywhere. */
export type Candidates = {
  whatsapp: string[];
  instagram: string[];
  reddit: string[];
  /** GitHub commit author emails in the target year, most frequent first. Local page only — never in stats. */
  github: string[];
};

/**
 * 1:1 chats for the same-person linking step: WhatsApp direct contacts and
 * Instagram DM threads for the target year, with message counts. Real
 * names: shown to the local user only, never logged or sent anywhere.
 */
export type PeopleCandidates = {
  whatsapp: { name: string; count: number }[];
  instagram: { folder: string; title: string; others: string[]; count: number }[];
};

/** One same-person link (same shape as a config.yaml `people:` entry). */
export type PeopleEntry = {
  whatsapp?: string;
  instagram?: string[];
  instagram_threads?: string[];
};

/** Equivalent of config.yaml for the browser build (saved builds without `people`/`me.github` stay valid). */
export type BuildConfig = {
  year: number;
  timezone: string; // IANA name
  language: "en" | "tr" | "auto";
  anonymize_contacts: boolean;
  me: { whatsapp: string[]; instagram: string[]; reddit: string; github?: string[] };
  people?: PeopleEntry[];
};

export type Progress = {
  stage: "runtime" | "files" | "whatsapp" | "instagram" | "reddit" | "google" | "steam" | "github" | "overall" | "done";
  /** 0..1 overall progress. */
  fraction: number;
};

/**
 * One build warning, structured so the UI can localize known warnings
 * (code + params rendered from the site dictionaries) and fall back to
 * `text` (the English wording from pipeline/wrapped/web.py) for unknown
 * ones. Legacy warnings stored as plain strings normalize to `{ text }`.
 */
export type BuildWarning = {
  /** Known-warning code (see engine/warnings.ts), absent for unknown warnings. */
  code?: string;
  params?: Record<string, string | number>;
  text: string;
};

export type BuildResult = {
  stats: Stats;
  /** Keyed by the path used in stats.json, e.g. "media/stickers/abc.webp". */
  media: Record<string, Blob>;
  warnings: BuildWarning[];
};

export interface Engine {
  /** Load Pyodide + the wrapped package. Idempotent. */
  init(onProgress?: (p: Progress) => void): Promise<void>;
  /** Register user files (zips, txt). May be called repeatedly; returns the cumulative scan. */
  addFiles(files: File[], onProgress?: (p: Progress) => void): Promise<ScanResult>;
  candidates(cfg: Pick<BuildConfig, "year" | "timezone">): Promise<Candidates>;
  peopleCandidates(cfg: Pick<BuildConfig, "year" | "timezone" | "me">): Promise<PeopleCandidates>;
  build(cfg: BuildConfig, onProgress?: (p: Progress) => void): Promise<BuildResult>;
  /**
   * Drop every uploaded file and all in-memory file state, so the engine
   * matches an empty file list. The real engine keeps its loaded runtime
   * (no Pyodide re-download); only the virtual /data tree is rebuilt.
   */
  reset(): Promise<void>;
}
