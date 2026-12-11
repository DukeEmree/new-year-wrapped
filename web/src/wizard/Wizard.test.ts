import { describe, expect, test } from "bun:test";
import { shouldLoadCandidates, whoLookupAfterInvalidation, type WhoLookupUiState } from "./whoLookup";
import { peopleLookupAfterInvalidation, shouldLoadPeopleCandidates, type PeopleLookupUiState } from "./peopleLookup";

describe("who-step candidates lookup invalidation", () => {
  test("dropping an in-flight lookup clears loading/error so returning to who reloads", () => {
    // Sequence from the finding: lookup in flight (loading, maybe stale
    // error), user changes inputs -> invalidation drops the lookup.
    let ui: WhoLookupUiState = { loading: true, error: "stale error" };
    expect(shouldLoadCandidates("who", null, ui)).toBe(false);
    ui = whoLookupAfterInvalidation();
    expect(ui).toEqual({ loading: false, error: null });
    // Back on the who step with no candidates: a fresh lookup must start.
    expect(shouldLoadCandidates("who", null, ui)).toBe(true);
  });

  test("control case: no invalidation, normal completion is unaffected", () => {
    expect(shouldLoadCandidates("who", null, { loading: false, error: null })).toBe(true);
    expect(shouldLoadCandidates("who", null, { loading: true, error: null })).toBe(false);
    expect(shouldLoadCandidates("who", null, { loading: false, error: "boom" })).toBe(false);
    expect(shouldLoadCandidates("year", null, { loading: false, error: null })).toBe(false);
    expect(
      shouldLoadCandidates("who", { whatsapp: [], instagram: [], reddit: [] }, { loading: false, error: null }),
    ).toBe(false);
  });
});

describe("people-step candidates lookup invalidation", () => {
  test("dropping an in-flight lookup clears loading/error so returning to people reloads", () => {
    let ui: PeopleLookupUiState = { loading: true, error: "stale error" };
    expect(shouldLoadPeopleCandidates("people", null, ui)).toBe(false);
    ui = peopleLookupAfterInvalidation();
    expect(ui).toEqual({ loading: false, error: null });
    expect(shouldLoadPeopleCandidates("people", null, ui)).toBe(true);
  });

  test("control case: only on the people step with nothing cached yet", () => {
    expect(shouldLoadPeopleCandidates("people", null, { loading: false, error: null })).toBe(true);
    expect(shouldLoadPeopleCandidates("people", null, { loading: true, error: null })).toBe(false);
    expect(shouldLoadPeopleCandidates("people", null, { loading: false, error: "boom" })).toBe(false);
    expect(shouldLoadPeopleCandidates("who", null, { loading: false, error: null })).toBe(false);
    expect(
      shouldLoadPeopleCandidates("people", { whatsapp: [], instagram: [] }, { loading: false, error: null }),
    ).toBe(false);
  });
});
