import { createEngine as createClientEngine } from "./client";
import { createMockEngine } from "./mock";
import type { Engine } from "./types";

/**
 * Single place that picks the engine implementation. The real Pyodide
 * worker engine (./client) is the default; `?mock=1` (in the search string
 * or the hash route's query, e.g. `#/create?mock=1`) forces the mock for
 * UI development. The mock stays importable for tests but is never the
 * default in a real build.
 */
export function createEngine(): Engine {
  const forceMock =
    typeof window !== "undefined" &&
    (new URLSearchParams(window.location.search).get("mock") === "1" ||
      new URLSearchParams(window.location.hash.split("?")[1] ?? "").get("mock") === "1");
  return forceMock ? createMockEngine() : createClientEngine();
}

/** Shared singleton used by the wizard / landing / play pages. */
export const engine: Engine = createEngine();
