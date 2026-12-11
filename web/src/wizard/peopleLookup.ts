import type { PeopleCandidates } from "../engine/types";
import type { StepId } from "./reducer";

/** Local UI flags for the async people-candidates lookup on the "people" step. */
export type PeopleLookupUiState = { loading: boolean; error: string | null };

/**
 * UI state after an in-flight lookup is invalidated (files/year/timezone/me
 * changed): the dropped lookup must not leave `loading` stuck true or a
 * stale error behind, or returning to the people step could never reload.
 */
export function peopleLookupAfterInvalidation(): PeopleLookupUiState {
  return { loading: false, error: null };
}

/** Whether entering the people step should kick off a people-candidates lookup. */
export function shouldLoadPeopleCandidates(
  step: StepId,
  candidates: PeopleCandidates | null,
  ui: PeopleLookupUiState,
): boolean {
  return step === "people" && candidates === null && !ui.loading && !ui.error;
}
