import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Playwright global setup: make sure the synthetic demo stats exist at
 * web/public/stats.json (created only when absent -- an existing file,
 * possibly real personal stats, is never overwritten). The webServer
 * command in playwright.config.ts runs the same script before its build
 * so the production bundle picks the demo stats up on a clean checkout.
 */
export default async function globalSetup(): Promise<void> {
  const dir = path.dirname(fileURLToPath(import.meta.url));
  execFileSync(process.execPath, [path.join(dir, "ensure-demo-stats.mjs")], { stdio: "inherit" });
}
