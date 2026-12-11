/**
 * Pure layout/behaviour helpers for the mobile player toolbar sheet.
 * Kept free of DOM/React so both the component, its unit tests and the
 * Playwright mobile-viewport test share the exact same rules.
 */

export type SheetActionKind = "export" | "instant" | "theme" | "navigation";

/**
 * Whether selecting a sheet action closes the sheet.
 *
 * Long-running exports (PNG / slide MP4 / ZIP) keep the sheet open while
 * busy so progress + Cancel stay reachable inside it; the user can still
 * dismiss the sheet (close button, scrim, Escape) and then use the
 * status pill + Cancel above the compact trigger. Everything else
 * (instant downloads, theme switches, navigation, opening another
 * dialog) closes the sheet.
 */
export function shouldCloseSheetAfterAction(kind: SheetActionKind): boolean {
  return kind !== "export";
}

export interface ViewportBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ViewportSize {
  width: number;
  height: number;
}

/** True when a bounding box lies entirely inside the viewport (no clipped edges). */
export function isBoxInsideViewport(box: ViewportBox, viewport: ViewportSize): boolean {
  return (
    box.width > 0 &&
    box.height > 0 &&
    box.x >= 0 &&
    box.y >= 0 &&
    box.x + box.width <= viewport.width &&
    box.y + box.height <= viewport.height
  );
}
