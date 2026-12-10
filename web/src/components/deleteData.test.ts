import { describe, expect, test } from "bun:test";
import { deleteMyData } from "./deleteData";

describe("deleteMyData", () => {
  test("runs every step even when clearBuild rejects, engine.reset first", async () => {
    const calls: string[] = [];
    const deps = {
      resetEngine: async () => {
        calls.push("reset");
      },
      clearMedia: () => {
        calls.push("media");
      },
      clearBuild: async () => {
        calls.push("build");
        throw new Error("idb blocked");
      },
    };
    let caught: unknown = null;
    try {
      await deleteMyData(deps);
    } catch (e) {
      caught = e;
    }
    expect(calls).toEqual(["reset", "media", "build"]);
    expect(caught).toBeInstanceOf(AggregateError);
    expect((caught as AggregateError).errors).toHaveLength(1);
    expect(String((caught as AggregateError).errors[0])).toContain("idb blocked");
  });

  test("collects multiple failures and still runs every step", async () => {
    const calls: string[] = [];
    const deps = {
      resetEngine: async () => {
        calls.push("reset");
        throw new Error("worker stuck");
      },
      clearMedia: () => {
        calls.push("media");
        throw new Error("revoke failed");
      },
      clearBuild: async () => {
        calls.push("build");
      },
    };
    let caught: unknown = null;
    try {
      await deleteMyData(deps);
    } catch (e) {
      caught = e;
    }
    expect(calls).toEqual(["reset", "media", "build"]);
    expect(caught).toBeInstanceOf(AggregateError);
    expect((caught as AggregateError).errors).toHaveLength(2);
  });

  test("resolves when every step succeeds", async () => {
    const calls: string[] = [];
    await deleteMyData({
      resetEngine: async () => {
        calls.push("reset");
      },
      clearMedia: () => {
        calls.push("media");
      },
      clearBuild: async () => {
        calls.push("build");
      },
    });
    expect(calls).toEqual(["reset", "media", "build"]);
  });
});
