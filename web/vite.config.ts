import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

export default defineConfig({
  base: "./",
  plugins: [react(), tailwindcss()],
  // shadcn / React Bits bileşenleri "@/..." ile içe aktarır (components.json)
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
});
