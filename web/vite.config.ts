import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig, type Plugin } from "vite";

// Plain .mjs helper shared with scripts/prepare-engine.mjs (no types).
// @ts-expect-error -- untyped local script module
import { buildWrappedZip } from "./scripts/wrapped-py.mjs";

const webDir = fileURLToPath(new URL(".", import.meta.url));
const pythonDir = path.join(webDir, "..", "pipeline", "wrapped");
const stubPath = path.join(webDir, "src", "engine", "dev", "stub_web.py");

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
      server.watcher.add(stubPath);
      server.watcher.on("change", (file) => {
        const normalized = file.split(path.sep).join("/");
        if ((normalized.startsWith(pythonDir.split(path.sep).join("/")) || file === stubPath) && file.endsWith(".py")) {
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

export default defineConfig({
  base: "./",
  plugins: [stripCspInDev(), react(), tailwindcss(), wrappedPyPlugin()],
  // shadcn / React Bits bileşenleri "@/..." ile içe aktarır (components.json)
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
});
