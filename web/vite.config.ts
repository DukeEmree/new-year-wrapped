import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig, type Plugin } from "vite";

// Plain .mjs helper shared with scripts/prepare-engine.mjs (no types).
// @ts-expect-error -- untyped local script module
import { buildWrappedZip } from "./scripts/wrapped-py.mjs";

const webDir = fileURLToPath(new URL(".", import.meta.url));
const pythonDir = path.join(webDir, "..", "pipeline", "wrapped");

let scheduled = false;
function rebuildWrappedZipSoon() {
  if (scheduled) return;
  scheduled = true;
  setTimeout(() => {
    scheduled = false;
    try {
      buildWrappedZip();
    } catch (err) {
      console.error(`[wrapped-py] ${err instanceof Error ? err.message : String(err)}`);
    }
  }, 150);
}

// Keeps web/public/py/wrapped.zip in sync with pipeline/wrapped during dev/build.
// Pyodide asset staging itself is done by scripts/prepare-engine.mjs,
// which the dev/build package scripts run before Vite starts.
function wrappedPyPlugin(): Plugin {
  return {
    name: "wrapped-py",
    buildStart() {
      buildWrappedZip();
    },
    configureServer(server) {
      server.watcher.add(pythonDir);
      server.watcher.on("change", (file) => {
        const normalized = file.split(path.sep).join("/");
        if (normalized.startsWith(pythonDir.split(path.sep).join("/")) && file.endsWith(".py")) {
          rebuildWrappedZipSoon();
        }
      });
    },
  };
}

const CSP_META = /\s*<meta\s+http-equiv="Content-Security-Policy"[^>]*>/i;

/**
 * The CSP meta tag in index.html ships in production builds, but is stripped
 * when Vite serves the page in dev — the dev client needs inline scripts and a
 * websocket for HMR, which the production policy forbids.
 */
function stripCspInDev(): Plugin {
  return {
    name: "wrapped-strip-csp-in-dev",
    transformIndexHtml(html, ctx) {
      if (ctx.server) return html.replace(CSP_META, "");
      return html;
    },
  };
}

/**
 * `public/music/` holds the CLI user's own (copyrighted, personal) songs for
 * `bun run film`. Vite copies the whole `public/` tree into `dist/`, which
 * would ship those files on the public site — strip `dist/music/` after the
 * build so personal audio can never be deployed. (Dev servers still serve
 * `public/music/` locally, which is exactly where the CLI film reads them.)
 */
function excludePersonalMusic(): Plugin {
  return {
    name: "wrapped-exclude-personal-music",
    closeBundle() {
      rmSync(path.join(webDir, "dist", "music"), { recursive: true, force: true });
    },
  };
}

export default defineConfig({
  base: "./",
  plugins: [stripCspInDev(), react(), tailwindcss(), wrappedPyPlugin(), excludePersonalMusic()],
  // shadcn / React Bits bileşenleri "@/..." ile içe aktarır (components.json)
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
});
