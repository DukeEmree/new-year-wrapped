import type { Engine } from "./types";
import { createMockEngine } from "./mock";

/**
 * Single place that picks the engine implementation.
 * INTEGRATION POINT (Lane B): when `web/src/engine/client.ts` lands, replace
 * `createMockEngine` below with Lane B's `createEngine` from "./client"
 * (keep `?mock=1` forcing the mock for UI development).
 */
export function createEngine(): Engine {
  const forceMock =
    typeof window !== "undefined" &&
    (new URLSearchParams(window.location.search).get("mock") === "1" ||
      new URLSearchParams(window.location.hash.split("?")[1] ?? "").get("mock") === "1");
  void forceMock;
  // INTEGRATION: return createClientEngine() here once Lane B's client.ts exists.
  return createMockEngine();
}

/** Shared singleton used by the wizard / landing / play pages. */
export const engine: Engine = createEngine();
