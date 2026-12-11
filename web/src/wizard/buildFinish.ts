/**
 * Deciding what to do with a finished build result.
 *
 * The user can change answers (e.g. switch anonymization back on) while a
 * build is running. The signature check must run BEFORE anything is
 * persisted: saving first would store the stale build's (e.g.
 * non-anonymized) stats in IndexedDB, and #/play would then show them even
 * though the wizard correctly discarded the result as stale.
 */

export type BuildSaveOutcome = "saved" | "stale";

export async function finishBuildResult<T>(
  result: T,
  opts: { isStale: () => boolean; save: (result: T) => Promise<void> },
): Promise<BuildSaveOutcome> {
  if (opts.isStale()) return "stale";
  await opts.save(result);
  return "saved";
}
