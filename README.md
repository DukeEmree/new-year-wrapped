<p align="center">
  <img src="docs/assets/banner.png" width="100%" alt="Wrapped — Spotify Wrapped for the rest of your apps" />
</p>

# Wrapped

Spotify Wrapped for the rest of your apps.

Drop in your local exports from WhatsApp, Instagram, Reddit, YouTube, Google, Steam, or GitHub. Pick a visual theme. Get interactive story slides, PNGs, MP4s, and a beat-synced video.

Everything runs on your own machine. Nothing is uploaded.

<p align="center">
  <img src="docs/assets/preview-notifications.gif" width="240" alt="Notifications theme preview" />
  <img src="docs/assets/preview-wrapped.gif" width="240" alt="Wrapped theme preview" />
  <img src="docs/assets/preview-passport.gif" width="240" alt="Passport theme preview" />
</p>
<p align="center">
  <sub>Three themes from the same data: <b>Notifications</b>, <b>Wrapped</b>, and <b>Passport</b>.</sub>
</p>

## Use it in your browser

No install needed: open **[dukeemree.github.io/new-year-wrapped](https://dukeemree.github.io/new-year-wrapped/)**, watch the synthetic demo or choose **Create your own**, and drop in your export ZIPs — a short wizard (files → year & timezone → slide language → “Who are you?” → privacy) builds your Wrapped entirely on your device.

- **Works in the browser:** WhatsApp (including stickers & GIF detection), Instagram, Reddit, Google Takeout (YouTube history, Search, Play Store, and Google Photos sidecars), Steam (upload the `.txt` or paste your purchase history), and GitHub (drop the “Export account data” `.tar.gz` as-is — it is streamed locally and its pack files are never loaded into memory wholesale). All three themes, single-PNG and all-slides ZIP downloads, a `stats.json` download, and beat-synced film MP4 export (desktop Chrome/Edge; draft 540p or full 1080p, with the built-in default track, your own song at its detected tempo, or silence) are included. Keep the finished build in `IndexedDB` across visits, or delete it anytime with **Delete my data**.
- The local CLI (`bun run stats`, `bun run demo`, `bun run film`, …) works exactly as before, GitHub included.
- **Privacy:** the pipeline runs locally in your browser as self-hosted Pyodide (WebAssembly) — your files are never uploaded, there is no analytics and no external request (the site ships a strict CSP allowing only same-origin and `blob:` sources). Raw exports are never saved; only the finished stats and sticker images are kept in your browser’s storage, on your device, deletable in one click. A desktop browser is recommended for large (100–550 MB) exports, which can strain phone memory.

## Try the demo

Want to click around before exporting anything? This generates fake demo numbers and opens the local Story Player:

```bash
bun run setup
bun run demo
bun run dev
```

You need **Node 22+**, **Bun**, **uv** (Python 3.12+), and **ffmpeg** / **ffprobe**.

## Let your AI set it up

You do not have to configure this by hand. Open the repo in **Claude Code, Codex, Cursor, Antigravity, or Gemini CLI** and paste:

> Read `AGENTS.md` and help me build my personal Wrapped. Run `bun run check:json`, ask which platforms I use, guide me through `docs/DATA_EXPORT.md`, set up `config.yaml`, and generate my slides and film.

Your agent can also rewrite the slide copy in another language, change the tone, sync your own song, or add new platforms.

## Sample slides

All previews below use synthetic demo data.

<p align="center">
  <img src="docs/assets/slide-wa-people.png" width="185" alt="WhatsApp top contacts slide" />
  <img src="docs/assets/slide-yt-music.png" width="185" alt="YouTube Music slide" />
  <img src="docs/assets/slide-gh-code.png" width="185" alt="GitHub code activity slide" />
  <img src="docs/assets/slide-coda-summary.png" width="185" alt="Year passport summary slide" />
</p>

### Lock-screen teaser

You can also prepend a short tap-to-open lock-screen intro to the film (`--teaser`):

<p align="center">
  <img src="docs/assets/preview-teaser.gif" width="220" alt="Lock-screen teaser animation" />
</p>

## Supported platforms

Every platform is optional. Missing platforms are skipped automatically.

- **WhatsApp** (Android & iOS chat zips, optional sticker/voice/GIF folders)
- **Instagram** (JSON or HTML export)
- **Reddit** (GDPR CSV export)
- **YouTube & Google** (Takeout JSON or HTML, plus optional Google Photos JSON sidecars)
- **Steam** (pasted purchase history text; USD, EUR, GBP, TRY)
- **GitHub** (account data export archive)

## Privacy

- Your raw exports stay in `data/` and never leave your computer.
- `data/`, `out/`, `config.yaml`, `stats.json`, and music files are all gitignored.
- Message text, comments, search queries, photo GPS data, card digits, and private repo names are never saved.
- People become initials (`A.`), groups become `Group 1`, and subreddits become `Community 1` by default.

## Manual setup

1. Install dependencies and create your config:
   ```bash
   bun run setup
   cp config.yaml.example config.yaml
   ```
2. Export the platforms you want using [docs/DATA_EXPORT.md](docs/DATA_EXPORT.md) and place them in `data/`.
3. Check what was detected:
   ```bash
   bun run check
   ```
4. Fill in `year`, `timezone`, and `me` in `config.yaml`.
5. Build stats and open the player:
   ```bash
   bun run stats
   bun run dev
   ```
6. Export slides or render the film:
   ```bash
   bun run export
   bun run film
   bun run film:fast
   ```

No GPU? Prefix render commands with `WRAPPED_GL=swangle`.

## Commands

- `bun run setup` — install Python and web dependencies
- `bun run check` — check tools, config, and `data/` folders (`check:json` for AI agents)
- `bun run demo` — generate synthetic demo data
- `bun run stats` — build `web/public/stats.json` from `data/`
- `bun run dev` — open the interactive Story Player
- `bun run export` — export all slides as 1080x1920 PNG and silent MP4
- `bun run film` — render the full vertical film (`film:fast` for fast cuts)
- `bun run prep-music -- --input song.mp3 --start 0 --bpm 120` — prep a WAV track for the film
- `bun run test` — run Python and web tests
- `bun run test:e2e` — build the site and run the Playwright end-to-end tests against `vite preview`

## More docs

- [docs/DATA_EXPORT.md](docs/DATA_EXPORT.md) — how to export data from each platform
- [AGENTS.md](AGENTS.md) — agent workflow, architecture rules, and adding new platforms
- [DESIGN.md](DESIGN.md) — visual design system for all three themes
- [pipeline/SCHEMA.md](pipeline/SCHEMA.md) — `stats.json` schema

## License

[MIT](LICENSE)
