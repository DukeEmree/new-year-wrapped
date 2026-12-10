import { engine } from "../engine/index";
import { clearMedia } from "../slides/media";
import { clearBuild } from "../store/index";

export type DeleteMyDataDeps = {
  resetEngine: () => Promise<void>;
  clearMedia: () => void;
  clearBuild: () => Promise<void>;
};

const DEFAULT_DEPS: DeleteMyDataDeps = {
  resetEngine: () => engine.reset(),
  clearMedia,
  clearBuild,
};

/**
 * Delete everything this browser holds for the user: engine files (the raw
 * uploaded exports), blob URLs, then the persisted build. Every step runs
 * even if an earlier one fails — engine.reset() goes first because it holds
 * the most sensitive data (raw exports) — and failures are rethrown as one
 * AggregateError after all steps have run.
 */
export async function deleteMyData(deps: DeleteMyDataDeps = DEFAULT_DEPS): Promise<void> {
  const errors: unknown[] = [];
  const steps: Array<() => Promise<void> | void> = [
    () => deps.resetEngine(),
    () => deps.clearMedia(),
    () => deps.clearBuild(),
  ];
  for (const step of steps) {
    try {
      await step();
    } catch (e) {
      errors.push(e);
    }
  }
  if (errors.length > 0) {
    throw new AggregateError(errors, "Failed to delete all data");
  }
}
