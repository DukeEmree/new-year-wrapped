/**
 * Pure parsing for the in-site export guide route:
 *   #/guide                 -> guide, top of the page
 *   #/guide/<platform>      -> guide, that platform's section
 *   #/guide/<anything-else> -> guide, top of the page (unknown platform)
 * A trailing slash and a ?query suffix (e.g. ?theme=…) are tolerated.
 */
export const GUIDE_PLATFORMS = ["whatsapp", "instagram", "reddit", "google", "steam", "github"] as const;
export type GuidePlatform = (typeof GUIDE_PLATFORMS)[number];

const PLATFORM_SET: ReadonlySet<string> = new Set(GUIDE_PLATFORMS);

function guidePath(hash: string): string | null {
  const route = hash.split("?")[0];
  if (route === "#/guide") return "";
  if (route.startsWith("#/guide/")) return route.slice("#/guide/".length);
  return null;
}

export function isGuideRoute(hash: string): boolean {
  return guidePath(hash) !== null;
}

/** The deep-linked platform, or null for the top of the guide (incl. unknown slugs). */
export function parseGuidePlatform(hash: string): GuidePlatform | null {
  const rest = guidePath(hash);
  if (rest === null) return null;
  const slug = rest.replace(/\/+$/, "");
  return PLATFORM_SET.has(slug) ? (slug as GuidePlatform) : null;
}

export function guideHref(platform?: GuidePlatform): string {
  return platform ? `#/guide/${platform}` : "#/guide";
}

/** DOM id of a platform's section on the guide page. */
export function guideSectionId(platform: GuidePlatform): string {
  return `guide-${platform}`;
}

/**
 * Where the user came from before opening the guide ("wizard" | "home"),
 * remembered in sessionStorage so the guide's Back link returns to the
 * wizard (with its in-memory files intact) when they came from there.
 */
export const GUIDE_ORIGIN_KEY = "wrapped-guide-origin";
export type GuideOrigin = "wizard" | "home";

export function markGuideOrigin(origin: GuideOrigin): void {
  try {
    window.sessionStorage.setItem(GUIDE_ORIGIN_KEY, origin);
  } catch {
    // Storage unavailable — the guide will just fall back to Home.
  }
}

export function readGuideOrigin(): GuideOrigin | null {
  try {
    return window.sessionStorage.getItem(GUIDE_ORIGIN_KEY) === "wizard" ? "wizard" : "home";
  } catch {
    return null;
  }
}

/**
 * Resolve the guide Back target: "wizard" only when the stored origin is
 * the wizard AND the wizard still has live in-memory state this session.
 * A direct load/reload of #/guide resurrects a stale stored "wizard" but
 * the wizard (and its files) is gone after a reload, so Back goes home.
 */
export function resolveGuideOrigin(stored: GuideOrigin | null, wizardHasState: boolean): GuideOrigin {
  return stored === "wizard" && wizardHasState ? "wizard" : "home";
}
