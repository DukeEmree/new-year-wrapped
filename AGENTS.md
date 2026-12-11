# AGENTS.md — AI Agent Playbook for Wrapped

This repository is an open-source template for generating a privacy-first, Spotify-Wrapped-style personal year in review (1080x1920 story slides, interactive local Story Player, and beat-synced MP4 films) from local data exports.

Any AI coding agent (Claude Code, Codex, Cursor, Antigravity, Gemini CLI, OpenCode, etc.) can guide a user from a fresh clone to their own finished Wrapped.

---

## 1. Non-Negotiable Privacy Rules

When working with a user's real data in `data/` or `config.yaml`:

- **NEVER read, quote, print, or log raw personal content** — no message bodies, comment texts, search queries, photo GPS coordinates, filenames, card digits, gift recipients, or private repo names.
- **NEVER commit** `data/`, `out/`, `config.yaml`, `web/public/stats.json`, `web/public/media/`, or `web/public/music/*`. They are all gitignored.
- **Prefer `bun run check:json`** to inspect what exports are present without opening personal files.
- **Keep `anonymize_contacts: true`** unless the user explicitly asks for real names (for a private-only build). When enabled, people become initials (`A.`), groups become `Group 1/2/...`, subreddits become `Community 1/2/...`, and contact names are scrubbed from `top_words`.
- If you run `bun run stats -- --show-candidates` to help the user identify their `me` values, do not copy contact names into repo files or commit messages.

---

## 2. Guided User Onboarding Flow

When a user asks you to build their Wrapped, follow these steps in order:

1. **Preflight check**
   - Run `bun run check:json`.
   - Report missing system tools (`uv`, `bun`, `node`, `ffmpeg`, `ffprobe`, `git`) and install dependencies with `bun run setup` if needed.
   - If the user wants to preview the design before exporting data, run `bun run demo` and `bun run dev` so they can explore all 3 visual worlds (`Notifications`, `Wrapped`, `Passport`) immediately.

2. **Choose platforms & export data**
   - Every platform is **optional** (WhatsApp, Instagram, Reddit, Google Takeout / YouTube / Google Photos, Steam, GitHub). Slides for missing platforms are skipped automatically.
   - Ask which platforms the user wants to include, then walk them through the exact export steps in `docs/DATA_EXPORT.md`.
   - Re-run `bun run check:json` after they place files into `data/` to verify folder structure and detected formats (JSON, HTML, ZIP, CSV, TXT, Git).

3. **Configure `config.yaml`**
   - Copy `config.yaml.example` to `config.yaml` if it does not exist.
   - Set `year`, `timezone` (IANA name such as `America/New_York`, `Europe/London`, `Europe/Istanbul`), `language` (`en`, `tr`, or `auto`), and `anonymize_contacts`.
   - Populate `me` (`whatsapp`, `instagram`, `reddit`, `github`). If unsure of exact display names, run `cd pipeline && uv run python build_stats.py --show-candidates`.
   - Optionally configure `people` to merge the same friend across WhatsApp and Instagram in the `overall` section.

4. **Build & verify statistics**
   - Run `bun run stats`.
   - Check the printed summary and warnings (e.g. unmatched `me` names or missing optional sub-files).
   - Run `bun run test` to validate `web/public/stats.json` against the strict Zod schema (`web/src/stats.ts`).

5. **Optional customization**
   - Ask if the user wants to:
     - Change slide language or rewrite slide copy/tone (`web/src/slides/*.tsx` and `web/src/slides/worlds/*.tsx`).
     - Add background music for the film using `bun run prep-music -- --input <song> --start <first_beat_sec> --bpm <bpm>` and update `BPM` in `web/src/film/config.ts`.
     - Add a new platform or custom slide (see Section 3 below).

6. **Preview & export**
   - Preview interactively: `bun run dev` (switch themes in UI or with `?theme=notifications`, `?theme=wrapped`, `?theme=passport`).
   - Visual spot-check PNGs: `bun run stills` (writes to `out/review/`).
   - Export all standalone story slides (PNG + silent MP4): `bun run export` (or `cd web && node scripts/export.mjs ../out notifications wrapped passport`).
   - Export full beat-synced film: `bun run film` (normal) or `bun run film:fast` (fast cut). Add `--draft` for quick 540x960 previews or `--teaser` for the lock-screen tap-to-open intro.
   - If rendering on a machine without GPU WebGL support, set `WRAPPED_GL=swangle`.

---

## 3. Architecture & Hard Rules

- **Pipeline computes, Web displays:** All aggregation, timezone conversion, and anonymization happen in `pipeline/` (Python). `web/` never parses raw exports or performs anonymization.
- **Single source of truth for schema:** `pipeline/SCHEMA.md` and `web/src/stats.ts` (strict Zod schema) must stay in sync. Adding a field to `build_stats.py` without updating `web/src/stats.ts` will fail `bun test`.
- **Frame-driven animations only inside slides:** Every animation inside `web/src/slides/` and `web/src/film/` MUST be driven by `useLocalFrame()` / `useCurrentFrame()`, `interpolate()`, and `spring()`. Never use `motion`, CSS transitions/keyframes, `setTimeout`, or `requestAnimationFrame` inside Remotion compositions. (`motion` is allowed only in the outer `StoryPlayer` shell.)
- **One content layer, three worlds:** Slides only import layout blocks from `web/src/slides/kit.tsx` (`Sheet`, `Title`, `Accent`, `Caption`, `Strong`, `BigNumber`, `Ranking`, `Series`, `Split`, `Tiles`, `Clock`, `Summary`). Never hardcode world-specific styles inside slide content files.
- **Safe zones:** Composition size is 1080x1920 at 30 fps. Keep critical content outside the top 250px and bottom 340px so Instagram/TikTok story chrome never overlaps text.
- **No external runtime requests:** Fonts (`Inter`, `Figtree`, `JetBrains Mono` with Latin + Latin-Ext) are bundled locally via `@fontsource`.

---

## 4. Extending & Customizing

### Add a new platform (e.g., Spotify, Discord, Letterboxd, Apple Health)
1. Create `pipeline/wrapped/<platform>/build.py` returning a privacy-safe dict or `None` when `data/<platform>/` is absent.
2. Wire it into `pipeline/build_stats.py` and `pipeline/wrapped/doctor.py`, and document its schema in `pipeline/SCHEMA.md`.
3. Add a strict nullable Zod object in `web/src/stats.ts` and sample data in `pipeline/wrapped/demo.py`.
4. Add a new `Section` key in `web/src/slides/world.tsx` (`SECTION`, `POSTER`), plus colors/seeds in `notifications.tsx`, `wrapped.tsx`, and `passport.tsx`.
5. Create `web/src/slides/<platform>.tsx` using only `kit.tsx` blocks, register slides in `web/src/slides/registry.ts`, and update `sectionOf()` in `web/src/film/config.ts`.
6. Add pytest coverage in `pipeline/tests/` and run `bun run test && bun run lint && bun run build`.

### Translate slides to another language
- Edit copy in `web/src/slides/*.tsx`, `web/src/slides/worlds/*.tsx`, `web/src/film/Bookends.tsx`, `web/src/film/Film.tsx`, `web/src/film/Teaser.tsx`, and `web/src/player/StoryPlayer.tsx`.
- Update `Intl.NumberFormat` locale and `MONTHS` in `web/src/slides/utils.ts`.
- Bundled fonts already include `latin` and `latin-ext` subsets (covering most European languages including Turkish, German, French, Spanish, Polish, etc.).

### Add a new visual world
1. Create `web/src/slides/worlds/<name>.tsx` exporting all 12 `Kit` components (`kit.tsx`).
2. Register the world in `WORLDS` (`web/src/slides/world.tsx`), `KITS` (`web/src/slides/kit.tsx`), and `WORLD_LABEL` (`web/src/player/StoryPlayer.tsx`).
3. Verify with `bun run build` and `node web/scripts/stills.mjs out/review <name>-opening`.

---

## 5. Web builder (browser app)

The same `pipeline/wrapped` Python also runs **in the browser** on the public site (`#/` landing, `#/demo`, `#/create` wizard, `#/play` restore from IndexedDB). The CLI flow above is unchanged; the browser is an additional front end over the identical builders.

- **Contract (single source of truth):** `web/src/engine/types.ts` defines `Engine`, `ScanResult`, `Candidates`, `PeopleCandidates`, `PeopleEntry`, `BuildConfig`, `Progress`, `BuildResult`. Do not change these shapes without updating every side together (`pipeline/wrapped/web.py`, `web/src/engine/worker.ts`/`client.ts`, and the UI). The same-person merge ships in the browser: the optional “Same person?” wizard step (between “Who are you?” and Privacy, only when both WhatsApp and Instagram are present) links 1:1 chats via `peopleCandidates` and sends them as `BuildConfig.people` (config.yaml-shaped, omitted when empty so saved builds stay valid). Build warnings are structured (`BuildWarning`: known `code` + `params` rendered from `web/src/i18n/{en,tr}.ts`, English `text` fallback for unknown codes; legacy plain-string warnings normalize to `{text}` — see `web/src/engine/warnings.ts`). `pipeline/wrapped/web.py` `_web_warnings` emits the codes; CLI warning text stays byte-identical.
- **Python entry module:** `pipeline/wrapped/web.py` exposes JSON-in/JSON-out `scan` / `candidates` / `people_candidates` / `build` strings (progress via callback). `build` runs the shared `wrapped/build_core.py` with `include_github` exactly when `github/repositories_000001.json` exists in the data dir, and writes sticker media under the output dir. `candidates` returns GitHub commit author emails (`github`) via the pure-Python reader — local page only, never in stats/warnings. `people_candidates` returns real 1:1 chat names/counts to the local page only (never logged); `build` validates `cfg.people` defensively (malformed entries ignored) and passes it through so `overall._top_people` merges before anonymization.
- **Engine wiring:** `web/src/engine/index.ts` returns the real worker-backed engine (`client.ts` → `worker.ts`) by default; `?mock=1` forces the mock (`mock.ts`, tests/UI dev only). The worker loads self-hosted Pyodide from `web/public/pyodide/` (staged + sha256-verified by `web/scripts/pyodide-assets.mjs`; **never a CDN**) and unpacks `py/wrapped.zip`, which `web/scripts/wrapped-py.mjs` builds automatically from `pipeline/wrapped/**/*.py` — there is no hand-maintained copy, and a missing `web.py` is a hard build failure.
- **Virtual `/data` layout:** mirrors the CLI `data/` layout. WhatsApp chat ZIPs are mounted as-is (WORKERFS, read lazily — never copied into Wasm memory); Instagram/Reddit/Takeout ZIPs are expanded with real text-entry content (`.json/.html/.htm/.csv/.txt`) and empty placeholder files for other media (builders only count those by path). Steam is a pasted/uploaded `.txt`. GitHub's “Export account data” archive (`.tar.gz` as downloaded, or a `.zip` repack) is streamed one archive at a time (`web/src/engine/tar.ts`: gzip via `DecompressionStream`, incremental ustar/GNU-longname/pax parsing, nothing buffered whole); only `repositories_*.json` (merged into one) and bare-repo `HEAD`/`packed-refs`/`refs/**`/pack+loose objects are kept, accumulated as Blobs and mounted read-only via WORKERFS at `/data/github` so pack files never enter Wasm memory. Python writes outputs under `/out`.
- **Privacy & network rules:** no external runtime requests, ever (CSP in `web/index.html`: `connect-src 'self' blob:` — `blob:` exists because Remotion’s `AnimatedImage` `fetch()`es sticker blob URLs; see the comment there for every directive). Raw exports are never persisted; only finished stats + sticker media go to IndexedDB (`web/src/store/`), with a visible **Delete my data** path. Never log raw names/content from the worker or wizard.
- **Exports in the browser:** PNG stills use `@remotion/web-renderer` at each slide’s settled (final) frame — the same frame `web/scripts/stills.mjs`/`export.mjs` use — via `web/src/player/png.ts`. Per-slide silent MP4/WebM from the player toolbar uses the same slide composition/props for the slide's full duration at 1080x1920 (`renderSlideVideo` in `web/src/player/video.ts`, dynamic-imported on click so the entry chunk stays lean). Film MP4/WebM export (`web/src/player/video.ts`, dialog lazily loaded from `web/src/components/VideoExportDialog.tsx`) renders the same `Film` composition via `renderMediaOnWeb` — or `TeaserFilm` when the dialog's "Start with teaser intro" toggle is on (duration `TEASER.frames + filmDuration(ids, profile, true, false)`, exactly like `teaserFilmMetadata`; the teaser's sfx need an audio track even with no film music): runtime `bpm`/`musicSrc`/`musicTrimFrames` props (`web/src/film/config.ts` `withBpm`, defaulting to the CLI constants so the CLI film is unchanged), codec probing via `canRenderMediaOnWeb` (prefer MP4/H.264/AAC, then MP4/MP3, then WebM VP9/VP8/AV1+Opus), and the `@remotion/media` `<Audio>` component (remotion's Html5Audio is unsupported in web-renderer; it renders identically in the CLI — this applies to `Film` and to the teaser sfx in `Teaser.tsx`, whose files ship same-origin under `dist/sfx/`). The film's music is the generated default track, the user's own song (decoded + tempo/first-beat detected in `web/src/film/beat.ts`, trimmed client-side like `prep_music.py`, session-memory only), or silence. `renderMediaOnWeb`'s remotion.pro usage ping is fire-and-forget (the render does not wait for it); our CSP (`connect-src 'self' blob:`) refuses that host, so no request ever completes — the e2e guards tolerate exactly that refusal and fail if such a request ever completes. Do not add a fetch monkeypatch to fake the licensing server's reply.
- **Default film track:** `web/scripts/default-music.mjs` deterministically synthesizes an original 120 BPM instrumental (CC0-1.0, credited in `web/public/music-default/default-track.json`), staged by `prepare-engine.mjs` (cached by script hash in `node_modules/.cache/default-music/`; AAC `.m4a` via ffmpeg when available, else WAV) into the gitignored `web/public/music-default/`. Swapping in a real CC0 track later = replace that audio file + update `default-track.json` (`file`, `bpm`, `firstBeat`, `durationSec`). The CLI user's personal songs in `web/public/music/` must never ship: a Vite `closeBundle` plugin deletes `dist/music/` (dev still serves it locally for `bun run film`; an e2e test asserts no audio under `dist/music/`).
- **Verify:** `cd web && bun run smoke:pyodide` (real `web.py` on lane-A fixtures under Node Pyodide) and `bun run test:e2e` from the repo root (Playwright against the production `vite preview` build, so the CSP is active).
