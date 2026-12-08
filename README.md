# Wrapped

Turn your own personal data exports from **WhatsApp, Instagram, Reddit, Google / YouTube / Photos, Steam, and GitHub** into a Spotify-Wrapped-style interactive Story Player, standalone 1080x1920 PNG/MP4 slides, and beat-synced vertical films.

**100% local & privacy-first.** Your raw exports never leave your machine, and message text, search queries, locations, payment digits, and private repo names are never written to `stats.json` or rendered on slides.

## Highlights

- **Three visual worlds, one content layer:** Switch between **Notifications** (lock-screen aurora + frosted glass cards), **Wrapped** (bold posters + grainy gradients), and **Passport** (security paper + rubber ink stamps + page turns) in the Player or export all three.
- **Six optional platforms:** Include any subset of WhatsApp (Android & iOS), Instagram (JSON & HTML), Reddit (GDPR CSV), Google Takeout (YouTube, Search, Play Store JSON/HTML + Photos metadata JSON), Steam (USD/EUR/GBP/TRY), and GitHub. Missing platforms are skipped automatically.
- **Built for AI coding agents:** Includes `AGENTS.md`, `CLAUDE.md`, `docs/DATA_EXPORT.md`, and privacy-safe CLI diagnostics (`bun run check:json`) so you can hand this repo to your favorite AI assistant and let it build your Wrapped with you.
- **Beat-synced films & teaser:** Render a full vertical film (`normal` or `fast` cut) with custom transitions and an optional lock-screen tap-to-open teaser.

---

## Requirements

- **Node.js 22+** (for Remotion rendering)
- **Bun** (package manager, web dev server, and `bun test`)
- **uv** (Python 3.12+ environment manager)
- **ffmpeg** and **ffprobe** (video verification, audio prep, and WhatsApp media probing)

---

## Quick Start (Try with Demo Data in 10 Seconds)

```bash
bun run setup
bun run demo
bun run dev
```

Open the local URL printed by Vite to explore all slides across **Notifications**, **Wrapped**, and **Passport** using synthetic demo data.

---

## Build Yours with an AI Coding Agent

Clone this repo, open it in **Claude Code, Codex, Cursor, Antigravity, or Gemini CLI**, and paste:

> Read `AGENTS.md` and help me build my personal Wrapped for this year. Start by running `bun run check:json`, ask me which platforms I want to include, walk me through exporting each one from `docs/DATA_EXPORT.md`, help me configure `config.yaml`, and generate my slides and film.

Your agent will follow the strict privacy rules in `AGENTS.md` and guide you step by step — and can also customize the language, tone, music BPM, or add new platforms/slides for you.

---

## Manual Workflow

1. **Install dependencies:**
   ```bash
   bun run setup
   cp config.yaml.example config.yaml
   ```
2. **Export your data** following [docs/DATA_EXPORT.md](docs/DATA_EXPORT.md) and place files under `data/`.
3. **Verify detected exports:**
   ```bash
   bun run check
   ```
4. **Configure `config.yaml`:** set `year`, `timezone`, `language`, and your `me` names/usernames (run `cd pipeline && uv run python build_stats.py --show-candidates` if you need to see candidate sender names).
5. **Generate `web/public/stats.json`:**
   ```bash
   bun run stats
   ```
6. **Preview in the Story Player:**
   ```bash
   bun run dev
   ```
7. **Export slides and films:**
   ```bash
   bun run export                                               # PNG + silent MP4 slides -> out/<world>/
   bun run film                                                 # full film -> out/<world>/film.mp4
   bun run film:fast                                            # fast-cut film -> out/<world>/film-fast.mp4
   cd web && node scripts/film.mjs ../out notifications --teaser --draft  # quick draft with teaser intro
   ```

> **Note:** On machines without GPU WebGL acceleration, prefix render commands with `WRAPPED_GL=swangle`.

---

## Commands Reference

Run from the repository root:

- `bun run setup` — install Python (`uv sync`) and web (`bun install`) dependencies
- `bun run check` — inspect tools, `config.yaml`, and `data/` readiness
- `bun run check:json` — machine-readable preflight check for AI agents
- `bun run demo` — generate synthetic `web/public/stats.json` and placeholder stickers
- `bun run stats` — build `web/public/stats.json` from `data/`
- `bun run prep-music -- --input <file> --start <sec> --bpm <bpm>` — trim and convert background music to WAV
- `bun run dev` — launch local Story Player
- `bun run studio` — open Remotion Studio
- `bun run test` — run Python pytest and Bun tests
- `bun run lint` — run oxlint
- `bun run build` — TypeScript check and production Vite build
- `bun run export` — render all available slides as PNG + MP4
- `bun run film` — render full beat-synced film
- `bun run film:fast` — render fast-cut film
- `bun run stills` — render final-frame PNGs for visual review

---

## Documentation

- [docs/DATA_EXPORT.md](docs/DATA_EXPORT.md) — step-by-step export instructions and privacy boundaries for all 6 platforms
- [AGENTS.md](AGENTS.md) — AI agent onboarding workflow, architecture rules, and customization guide
- [DESIGN.md](DESIGN.md) — visual design system for Notifications, Wrapped, and Passport worlds
- [pipeline/SCHEMA.md](pipeline/SCHEMA.md) — `stats.json` contract

## License

[MIT](LICENSE)
