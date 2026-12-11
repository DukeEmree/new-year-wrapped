import { describe, expect, test } from "bun:test";
import { attemptDelete } from "./deleteConfirm";

describe("attemptDelete (#7 delete failure must surface, not leak)", () => {
  test("resolving onConfirm reports success", async () => {
    let ran = false;
    const ok = await attemptDelete(async () => {
      ran = true;
    });
    expect(ok).toBe(true);
    expect(ran).toBe(true);
  });

  test("rejecting onConfirm resolves false (dialog stays open with retry) instead of throwing", async () => {
    const ok = await attemptDelete(async () => {
      throw new Error("IndexedDB blocked");
    });
    expect(ok).toBe(false);
  });

  test("a retry after failure can still succeed", async () => {
    let calls = 0;
    const onConfirm = async () => {
      calls++;
      if (calls === 1) throw new Error("transient failure");
    };
    expect(await attemptDelete(onConfirm)).toBe(false);
    expect(await attemptDelete(onConfirm)).toBe(true);
    expect(calls).toBe(2);
  });
});
