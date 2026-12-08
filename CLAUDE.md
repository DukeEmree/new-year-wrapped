# CLAUDE.md

Read `AGENTS.md` first — it is the canonical playbook for this repository.

## Quick Rules
- **Privacy first:** Never print, quote, or commit raw user data from `data/` or `config.yaml`. Use `bun run check:json` to inspect export readiness safely.
- **Verify changes:** Run `bun run test`, `bun run lint`, and `bun run build` after edits.
- **No external runtime assets:** Keep fonts bundled and slide animations strictly frame-driven (`useLocalFrame` / `useCurrentFrame`).
- **Export instructions:** Direct users to `docs/DATA_EXPORT.md` for step-by-step data exports for WhatsApp, Instagram, Reddit, Google Takeout, Steam, and GitHub.
