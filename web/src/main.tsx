import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./styles.css";
import "./site.css";
import App from "./App.tsx";

const staticBase = new URL(import.meta.env.BASE_URL, window.location.href).pathname.replace(/\/$/, "");
if (staticBase) {
  (window as Window & { remotion_staticBase?: string }).remotion_staticBase = staticBase;
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
