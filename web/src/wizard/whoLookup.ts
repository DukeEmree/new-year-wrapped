import type { Candidates } from "../engine/types";
import type { StepId } from "./reducer";

/** Local UI flags for the async candidates lookup on the "who" step. */
export type WhoLookupUiState = { loading: boolean; error: string | null };

/**
 * UI state after an in-flight lookup is invalidated (files/year/timezone
 * changed): the dropped lookup must not leave `loading` stuck true or a
 * stale error behind, or returning to the who step could never reload.
 */
export function whoLookupAfterInvalidation(): WhoLookupUiState {
  return { loading: false, error: null };
}

/** Whether entering the who step should kick off a candidates lookup. */
export function shouldLoadCandidates(step: StepId, candidates: Candidates | null, ui: WhoLookupUiState): boolean {
  return step === "who" && candidates === null && !ui.loading && !ui.error;
}
