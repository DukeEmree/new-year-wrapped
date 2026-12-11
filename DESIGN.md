---
name: Wrapped Design System
description: Personal year-in-review slides across three visual worlds, built from one shared component kit.
colors:
  lock-ink: "#0a0c11"
  paper: "#f4f6fa"
  paper-dim: "#aab3c2"
  accent: "#4c8dff"
  whatsapp: "#25d366"
  instagram: "#e1306c"
  reddit: "#ff5700"
  google: "#ff3b30"
  steam: "#5ab4f0"
  github: "#a78bfa"
  year-end: "#8b7bff"
typography:
  notifications-title:
    fontFamily: "Inter, sans-serif"
    fontSize: "92px"
    fontWeight: 700
    lineHeight: 1.04
    letterSpacing: "-0.025em"
  notifications-hero:
    fontFamily: "Inter, sans-serif"
    fontSize: "176px"
    fontWeight: 800
    letterSpacing: "-0.045em"
  wrapped-title:
    fontFamily: "Figtree, sans-serif"
    fontSize: "104px"
    fontWeight: 900
    lineHeight: 1.04
    letterSpacing: "-0.035em"
  wrapped-hero:
    fontFamily: "Figtree, sans-serif"
    fontSize: "250px"
    fontWeight: 900
    letterSpacing: "-0.055em"
  passport-title:
    fontFamily: "Figtree, sans-serif"
    fontSize: "88px"
    fontWeight: 800
    lineHeight: 1.03
    letterSpacing: "-0.025em"
spacing:
  safe-top: "250px"
  safe-bottom: "340px"
---

# Design System

## Overview

One content layer, three visual worlds. Slide components (`web/src/slides/*.tsx`) compose only shared blocks from `web/src/slides/kit.tsx`: `Sheet`, `Title`, `Accent`, `Caption`, `Strong`, `BigNumber`, `Ranking`, `Series`, `Split`, `Tiles`, `Clock`, and `Summary`.

Each visual world implements those 12 primitives in its own language (`web/src/slides/worlds/`):

- **Notifications (`notifications`, default):** The year returns as lock-screen notifications over a dark wallpaper (`#0a0c11`) with a section-colored WebGL2 aurora. Content sits in frosted-glass cards (`rgba(244,246,250,0.11)`) with a crisp white hero card for headline metrics. Card timestamps reflect the section's peak hour of the year.
- **Wrapped (`wrapped`):** Saturated per-section poster backgrounds with animated WebGL2 grainy gradients, sweeping highlighter accents, and bold `Figtree` display typography.
- **Passport (`passport`):** Cream security paper (`#efe7d6`) with subtle SVG guilloche waves, tilted rubber ink stamps with noise-textured edges, holographic visa labels, a perforated year punch, and a `JetBrains Mono` MRZ summary footer.

## Colors

### Notifications world
- **Lock Ink** (`#0a0c11`): wallpaper and Story Player background.
- **Paper** (`#f4f6fa`): primary text and hero card background.
- **Paper Dim** (`#aab3c2`): secondary text (8.6:1 contrast on Lock Ink).
- **Section colors:** Overture & Platforms `#4c8dff`, WhatsApp `#25d366`, Instagram `#e1306c`, Reddit `#ff5700`, YouTube & Google `#ff3b30`, Steam `#5ab4f0`, GitHub `#a78bfa`, Coda `#8b7bff`.

### Wrapped world (`POSTER` in `web/src/slides/world.tsx`)
- Overture: deep indigo `#1b1846`, lime accent `#c6ff3d`, white text.
- Platforms: forest green `#0c3a2c`, lime accent, white text.
- WhatsApp: lime `#c6ff3d`, dark text.
- Instagram: hot pink `#ff4f9a`, dark text.
- Reddit: bright orange `#ff6a1f`, dark text.
- YouTube & Google: midnight `#0f1722`, yellow accent `#ffd23d`, white text.
- Steam: deep steel blue `#10213a`, cyan accent `#7ef0ff`, white text.
- GitHub: soft lavender `#e6e0ff`, deep violet text.
- Coda: royal plum `#24174f`, yellow accent `#ffd23d`, white text.

### Passport world (`INK` in `web/src/slides/worlds/passport.tsx`)
- Paper `#efe7d6`, label paper `#f8f3e8`, navy ink `#1f3b4d`, and darkened section-tinted stamp inks for legible contrast on cream paper.

## Typography

- **Inter** (400–800, bundled Latin + Latin-Ext): Notifications world and Story Player shell.
- **Figtree** (variable 300–900, bundled Latin + Latin-Ext): Wrapped and Passport worlds.
- **JetBrains Mono** (variable 100–800): Passport MRZ footer.
- All animated counters use `font-variant-numeric: tabular-nums`. Minimum slide text size is `32px` so every label remains readable on a phone screen in 2–3 seconds.

## Layout & Safe Zones

- Canvas: `1080x1920`, `30 fps`.
- Top `250px` and bottom `340px` stay clear of critical content so social story UI overlays never hide metrics.
- Story Player scales the 9:16 composition to `min(100vw, calc(100dvh * 9 / 16))`.

## Motion Rules

- **Strictly frame-driven:** Inside slides and films, every animation derives from `useLocalFrame()` / `useCurrentFrame()`, `interpolate()`, and `spring()`. Browser preview and rendered MP4s match frame-for-frame.
- **Staggered entrances:** `Sheet` staggers child blocks starting at frame 6, spaced 12 frames apart.
- **WebGL2 backgrounds:** Aurora (`notifications`) and Grainient (`wrapped`) read `frame / fps`. GPU rendering uses `angle-egl`; CPU fallback uses `WRAPPED_GL=swangle`.
- **Transitions (`web/src/film/transitions.tsx`):** Within-section cuts alternate `whip` and `punch` (`slam`, `glitch`, `zoomThrough`, `spin` in fast mode); cross-section cuts cycle `wave`, `pixels`, `iris`, and `blinds` (`pageTurn` in Passport world).

## Site UI (web shell, not slides)

The public site (`#/`, `#/guide`, `#/create`, player toolbar/dialogs) uses shadcn/ui-style primitives in `web/src/components/ui/` (`Button`, `Card`, `Badge`, `Dialog`, `Tabs`, `Progress`, `Input`, `Textarea`, `Separator`) on a dark-only token mapping in `web/src/styles.css` (`@theme`: background `#0a0c11`, foreground `#f4f6fa`, card `#12151d`, primary/ring `#4c8dff`, border/input `#262c3a`, destructive `#dc2626`). Site-only base styles live in `web/src/site.css`, imported only by `web/src/main.tsx` and scoped under `.site-root`, so nothing leaks into Remotion slide renders (verified by byte-identical stills before/after). Display headings use bundled Figtree (`font-poster`); body uses Inter. The landing hero lazily loads the React Bits `Aurora` WebGL background (`web/src/components/reactbits/`) behind a fanned stack of real demo slide stills generated by `web/scripts/landing-shots.mjs` into `web/public/landing/` (synthetic demo data only, guarded by `landing-shots-guard.mjs`). All motion respects `prefers-reduced-motion`.
