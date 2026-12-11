import { describe, expect, test } from "bun:test";
import { instagramThreadLabel } from "./PeopleStep";

describe("instagramThreadLabel", () => {
  test("prefers the thread title, then participants, then the folder", () => {
    expect(instagramThreadLabel({ folder: "sam_111", title: "Sam Sample", others: ["Sam Sample"] })).toBe("Sam Sample");
    expect(instagramThreadLabel({ folder: "sam_111", title: "", others: ["Sam Sample"] })).toBe("Sam Sample");
    expect(instagramThreadLabel({ folder: "instagramuser_111", title: "", others: [] })).toBe("instagramuser_111");
  });
});
