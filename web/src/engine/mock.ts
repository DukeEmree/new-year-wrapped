/**
 * Mock browser engine for Lane C UI work (before Lane B's Pyodide worker lands).
 * Simulates realistic timing/progress, infers platforms from file names,
 * returns a fixed fake candidate list, and builds from the demo stats.json
 * plus a generated sticker blob. Timing is injectable so tests stay fast.
 */
import { loadStats, type Stats } from "../stats";
import type { BuildConfig, BuildResult, Candidates, Engine, PeopleCandidates, Platform, Progress, ScanResult } from "./types";

export type MockEngineOptions = {
  /** Total simulated runtime-load time for init(), ms. Default 2000. */
  runtimeMs?: number;
  /** Delay between progress steps in addFiles/build, ms. Default 120. */
  stepMs?: number;
  /** Override the demo stats source (tests). Default: fetch `${BASE_URL}stats.json`. */
  loadDemoStats?: () => Promise<Stats>;
};

const PLATFORMS: Platform[] = ["whatsapp", "instagram", "reddit", "google", "steam", "github"];

/** 1x1 transparent PNG — the mock's generated sticker. */
const PNG_1X1 = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=";

function delay(ms: number): Promise<void> {
  return ms > 0 ? new Promise((r) => setTimeout(r, ms)) : Promise.resolve();
}

function platformFor(fileName: string): Platform | null {
  const n = fileName.toLowerCase();
  if (/\.(tar\.gz|tgz|tar)$/.test(n) || /github|repositories_0/.test(n)) return "github";
  if (/whatsapp|_chat\.|chat-\d|wa[_-]|^chat/.test(n)) return "whatsapp";
  if (/instagram|your_instagram|ig[_-]|meta[_-]/i.test(n)) return "instagram";
  if (/reddit/.test(n)) return "reddit";
  if (/takeout|youtube|google/.test(n)) return "google";
  if (/steam/.test(n) || n.endsWith(".txt")) return "steam";
  return null;
}

const FAKE_CANDIDATES: Candidates = {
  whatsapp: ["Alex Sample", "Sam Sample"],
  instagram: ["alex.sample"],
  reddit: ["u/alex-sample"],
  github: ["alex.sample@example.com", "sam.sample@example.com"],
};

const FAKE_PEOPLE_CANDIDATES: PeopleCandidates = {
  whatsapp: [{ name: "Sam Sample", count: 7 }],
  instagram: [{ folder: "sam_sample_111", title: "Sam Sample", others: ["Sam Sample"], count: 3 }],
};

export function createMockEngine(opts: MockEngineOptions = {}): Engine {
  const runtimeMs = opts.runtimeMs ?? 2000;
  const stepMs = opts.stepMs ?? 120;
  const loadDemo = opts.loadDemoStats ?? (() => loadStats(`${import.meta.env.BASE_URL}stats.json`));

  let initialized = false;
  const files: string[] = [];

  async function emit(onProgress: ((p: Progress) => void) | undefined, p: Progress): Promise<void> {
    onProgress?.(p);
    await delay(stepMs);
  }

  function scan(): ScanResult {
    const counts = new Map<Platform, number>();
    const unrecognized: string[] = [];
    for (const name of files) {
      const p = platformFor(name);
      if (p) counts.set(p, (counts.get(p) ?? 0) + 1);
      else unrecognized.push(name);
    }
    const platforms = Object.fromEntries(
      PLATFORMS.map((p) => {
        const n = counts.get(p) ?? 0;
        return [
          p,
          {
            status: n > 0 ? "ready" : "missing",
            detail: { files: n },
          } as ScanResult["platforms"][Platform],
        ];
      }),
    ) as ScanResult["platforms"];
    return { platforms, unrecognized, rejected: [] };
  }

  return {
    async init(onProgress) {
      if (initialized) {
        onProgress?.({ stage: "runtime", fraction: 1 });
        return;
      }
      const steps = 4;
      for (let i = 0; i <= steps; i++) {
        onProgress?.({ stage: "runtime", fraction: i / steps });
        await delay(runtimeMs / steps);
      }
      initialized = true;
    },

    async addFiles(newFiles, onProgress) {
      for (const f of newFiles) files.push(f.name);
      const total = Math.max(1, files.length);
      for (let i = 1; i <= files.length; i++) {
        await emit(onProgress, { stage: "files", fraction: i / total });
      }
      if (files.length === 0) onProgress?.({ stage: "files", fraction: 1 });
      return scan();
    },

    async candidates(_cfg) {
      const s = scan();
      const present = (p: Platform) => files.length === 0 || s.platforms[p].status !== "missing";
      return {
        whatsapp: present("whatsapp") ? [...FAKE_CANDIDATES.whatsapp] : [],
        instagram: present("instagram") ? [...FAKE_CANDIDATES.instagram] : [],
        reddit: present("reddit") ? [...FAKE_CANDIDATES.reddit] : [],
        github: present("github") ? [...FAKE_CANDIDATES.github] : [],
      };
    },

    async peopleCandidates(_cfg): Promise<PeopleCandidates> {
      const s = scan();
      const present = (p: Platform) => files.length === 0 || s.platforms[p].status !== "missing";
      return {
        whatsapp: present("whatsapp") ? FAKE_PEOPLE_CANDIDATES.whatsapp.map((c) => ({ ...c })) : [],
        instagram: present("instagram")
          ? FAKE_PEOPLE_CANDIDATES.instagram.map((c) => ({ ...c, others: [...c.others] }))
          : [],
      };
    },

    async build(cfg: BuildConfig, onProgress): Promise<BuildResult> {
      const s = scan();
      const stages: Progress["stage"][] = ["files"];
      if (files.length === 0 || s.platforms.whatsapp.status !== "missing") stages.push("whatsapp");
      if (files.length === 0 || s.platforms.instagram.status !== "missing") stages.push("instagram");
      if (files.length === 0 || s.platforms.reddit.status !== "missing") stages.push("reddit");
      if (files.length === 0 || s.platforms.google.status !== "missing") stages.push("google");
      if (files.length === 0 || s.platforms.steam.status !== "missing") stages.push("steam");
      if (files.length === 0 || s.platforms.github.status !== "missing") stages.push("github");
      stages.push("overall");

      // Announce the runtime is ready, then walk the per-platform stages.
      await emit(onProgress, { stage: "runtime", fraction: 0 });
      for (let i = 0; i < stages.length; i++) {
        await emit(onProgress, { stage: stages[i], fraction: (i + 1) / (stages.length + 1) });
      }

      const demo = await loadDemo();
      const stats: Stats = { ...demo, year: cfg.year };
      const bytes = Uint8Array.from(atob(PNG_1X1), (c) => c.charCodeAt(0));
      const media: Record<string, Blob> = {
        "media/stickers/mock-sticker.webp": new Blob([bytes.buffer as ArrayBuffer], { type: "image/webp" }),
      };
      await emit(onProgress, { stage: "done", fraction: 1 });
      return { stats, media, warnings: [] };
    },

    async reset() {
      // Soft reset (matches the real engine): files are dropped but the
      // simulated runtime stays loaded, so init() stays a cheap no-op.
      files.length = 0;
    },
  };
}
