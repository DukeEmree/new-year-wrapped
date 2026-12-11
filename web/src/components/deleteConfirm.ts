/**
 * Run the confirmed deletion, reporting failure as `false` instead of
 * throwing. The dialog uses the result to stay open with a retry affordance
 * on failure instead of leaking an unhandled rejection and silently
 * un-busy-ing (which looked like the deletion had simply not happened).
 */
export async function attemptDelete(onConfirm: () => Promise<void>): Promise<boolean> {
  try {
    await onConfirm();
    return true;
  } catch {
    return false;
  }
}
