import { describe, expect, test } from "bun:test";
import { candidateOptions } from "./WhoStep";

describe("candidateOptions", () => {
  test("merges selected custom names into the selectable list", () => {
    expect(candidateOptions(["alice"], ["bob"])).toEqual(["alice", "bob"]);
    expect(candidateOptions([], ["bob"])).toEqual(["bob"]);
    expect(candidateOptions(["alice"], ["alice"])).toEqual(["alice"]);
    expect(candidateOptions(["alice"], [])).toEqual(["alice"]);
    expect(candidateOptions([], [])).toEqual([]);
  });
});
