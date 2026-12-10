import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import { defineConfig, type Plugin } from "vite";

const CSP_META = /\s*<meta\s+http-equiv="Content-Security-Policy"[^>]*>/i;

/**
 * Lane C CSP: the meta tag in index.html ships in production builds, but is
 * stripped when Vite serves the page in dev — the dev client needs inline
 * scripts and a websocket for HMR, which the production policy forbids.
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
  plugins: [stripCspInDev(), react(), tailwindcss()],
  // shadcn / React Bits bileşenleri "@/..." ile içe aktarır (components.json)
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
});
