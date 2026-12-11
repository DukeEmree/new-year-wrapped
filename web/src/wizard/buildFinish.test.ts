import { describe, expect, test } from "bun:test";
import { finishBuildResult } from "./buildFinish";

describe("finishBuildResult (#4 stale build must not overwrite the saved build)", () => {
  test("fresh result is saved exactly once", async () => {
    const saved: string[] = [];
    const outcome = await finishBuildResult("result", {
      isStale: () => false,
      save: async (r) => {
        saved.push(r);
      },
    });
    expect(outcome).toBe("saved");
    expect(saved).toEqual(["result"]);
  });

  test("stale result is never saved (check runs before save)", async () => {
    const order: string[] = [];
    const outcome = await finishBuildResult("stale-result", {
      isStale: () => {
        order.push("check");
        return true;
      },
      save: async () => {
        order.push("save");
      },
    });
    expect(outcome).toBe("stale");
    expect(order).toEqual(["check"]);
  });

  test("anonymize flipped on mid-build: the off-result is discarded, nothing saved", async () => {
    let currentAnonymize = true; // flipped on while the build ran
    const saved: unknown[] = [];
    const outcome = await finishBuildResult("result-built-with-anonymize-off", {
      isStale: () => currentAnonymize !== false,
      save: async (r) => {
        saved.push(r);
      },
    });
    currentAnonymize = true;
    expect(outcome).toBe("stale");
    expect(saved).toEqual([]);
  });
});
