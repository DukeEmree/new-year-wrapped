/**
 * Wizard file-list bookkeeping: identity, dedup, and the pasted-Steam marker.
 *
 * Identity is (name, size, lastModified) — the same triple `buildSignature`
 * fingerprints. Two genuinely different files that merely share a name have
 * different sizes/mtimes and are both kept (the layout planner uniquifies
 * their destination names); re-selecting the exact same file is a no-op so
 * its data is never counted twice.
 */

export function fileIdentity(file: File): string {
  return `${file.name}\u0000${file.size}\u0000${file.lastModified}`;
}

/**
 * Files created from the pasted Steam textarea are marked in a WeakSet, so
 * a later paste can REPLACE the previous pasted file instead of adding a
 * second copy (which the layout planner would uniquify into a second Steam
 * txt and double-count purchases). A real upload that merely shares the
 * visible file name is never marked and is never replaced.
 */
const pastedSteamFiles = new WeakSet<File>();

export const PASTED_STEAM_FILE_NAME = "steam-purchase-history.txt";

export function createPastedSteamFile(text: string): File {
  const file = new File([text], PASTED_STEAM_FILE_NAME, { type: "text/plain" });
  pastedSteamFiles.add(file);
  return file;
}

export function isPastedSteamFile(file: File): boolean {
  return pastedSteamFiles.has(file);
}

/**
 * Merge `incoming` files into the wizard's existing list.
 *
 * - Exact duplicates (same name+size+lastModified) are dropped, within the
 *   incoming batch and against the existing list.
 * - If the batch contains a pasted Steam file, any previously pasted Steam
 *   file is removed first (the new paste replaces it); real uploads with the
 *   same visible name are untouched.
 * - Returns the existing array (same reference) when nothing changed, so
 *   callers can skip dispatching/scanning for a pure re-selection.
 */
export function mergeWizardFiles(existing: File[], incoming: File[]): File[] {
  const base = incoming.some(isPastedSteamFile) ? existing.filter((f) => !isPastedSteamFile(f)) : existing;
  const seen = new Set(base.map(fileIdentity));
  const added: File[] = [];
  for (const file of incoming) {
    const id = fileIdentity(file);
    if (seen.has(id)) continue;
    seen.add(id);
    added.push(file);
  }
  if (base === existing && added.length === 0) return existing;
  return [...base, ...added];
}
