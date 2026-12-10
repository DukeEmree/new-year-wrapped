import { afterEach, describe, expect, test } from "bun:test";
import { clearMedia, mediaSrc, registerMedia } from "./media";

describe("mediaSrc resolver", () => {
  afterEach(() => clearMedia());

  test("registered blob path resolves to the blob URL, others fall back to staticFile path", () => {
    const blob = new Blob(["x"], { type: "image/webp" });
    const revoke = registerMedia({ "media/stickers/a.webp": blob });
    const src = mediaSrc("media/stickers/a.webp");
    expect(src.startsWith("blob:")).toBe(true);
    const fallback = mediaSrc("media/stickers/missing.webp");
    expect(fallback.includes("media/stickers/missing.webp")).toBe(true);
    expect(fallback.startsWith("blob:")).toBe(false);
    revoke();
    // After revoke, the path falls back again.
    expect(mediaSrc("media/stickers/a.webp").startsWith("blob:")).toBe(false);
  });

  test("normalizes a leading slash on lookup", () => {
    registerMedia({ "media/stickers/b.webp": new Blob(["y"]) });
    expect(mediaSrc("/media/stickers/b.webp").startsWith("blob:")).toBe(true);
  });
});
