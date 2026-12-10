/**
 * Media resolver for slide images (stickers/GIFs referenced in stats as
 * "media/stickers/x.webp"). In the browser builder those bytes arrive as
 * Blobs from IndexedDB instead of public/ files, so registered paths resolve
 * to blob URLs; everything else falls back to Remotion's staticFile().
 */
import { staticFile } from "remotion";

const registry = new Map<string, string>();

function normalize(path: string): string {
  return path.replace(/^\.\//, "").replace(/^\//, "");
}

/** Register build media blobs; returns a cleanup that revokes their object URLs. */
export function registerMedia(media: Record<string, Blob>): () => void {
  const created: string[] = [];
  for (const [path, blob] of Object.entries(media)) {
    const key = normalize(path);
    const prev = registry.get(key);
    if (prev) URL.revokeObjectURL(prev);
    const url = URL.createObjectURL(blob);
    registry.set(key, url);
    created.push(key);
  }
  return () => {
    for (const key of created) {
      const url = registry.get(key);
      if (url) {
        URL.revokeObjectURL(url);
        registry.delete(key);
      }
    }
  };
}

/** Revoke every registered blob URL (on delete/unmount). */
export function clearMedia(): void {
  for (const url of registry.values()) URL.revokeObjectURL(url);
  registry.clear();
}

export function mediaSrc(path: string): string {
  const hit = registry.get(normalize(path));
  if (hit) return hit;
  try {
    return staticFile(path);
  } catch {
    // staticFile needs a Remotion/browser base; unit tests run headless.
    return `/${normalize(path)}`;
  }
}
