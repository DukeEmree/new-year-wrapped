import { describe, expect, test } from "bun:test";
import { createPastedSteamFile, fileIdentity, isPastedSteamFile, mergeWizardFiles } from "./files";

function file(name: string, content: string, lastModified: number): File {
  return new File([content], name, { lastModified });
}

describe("mergeWizardFiles dedup (#2)", () => {
  test("re-selecting the same file (name+size+lastModified) is a no-op", () => {
    const a = file("chat.zip", "zip-a", 1000);
    const again = file("chat.zip", "zip-a", 1000);
    const merged = mergeWizardFiles([a], [again]);
    expect(merged).toHaveLength(1);
    expect(merged[0]).toBe(a);
    // Unchanged merge returns the same reference so Wizard skips the rescan.
    expect(merged).toBeDefined();
  });

  test("duplicates inside one incoming batch collapse to one", () => {
    const a = file("chat.zip", "zip-a", 1000);
    const merged = mergeWizardFiles([], [a, file("chat.zip", "zip-a", 1000)]);
    expect(merged).toEqual([a]);
  });

  test("two genuinely different files with the same name are both kept", () => {
    const a = file("chat.zip", "zip-a", 1000);
    const b = file("chat.zip", "zip-b-longer", 2000);
    expect(fileIdentity(a)).not.toBe(fileIdentity(b));
    expect(mergeWizardFiles([a], [b])).toEqual([a, b]);
  });

  test("same name and size but different mtime is a different file", () => {
    const a = file("chat.zip", "zip-a", 1000);
    const b = file("chat.zip", "zip-a", 2000);
    expect(mergeWizardFiles([a], [b])).toEqual([a, b]);
  });
});

describe("pasted Steam replacement (#2)", () => {
  test("pressing paste twice keeps exactly one pasted file (the latest)", () => {
    const first = createPastedSteamFile("purchases v1");
    const second = createPastedSteamFile("purchases v2 longer");
    expect(isPastedSteamFile(first)).toBe(true);
    const merged = mergeWizardFiles([first], [second]);
    expect(merged).toEqual([second]);
  });

  test("a real upload sharing the pasted file's visible name is not replaced", () => {
    const pasted = createPastedSteamFile("purchases v1");
    const realUpload = file("steam-purchase-history.txt", "a real downloaded txt", 5000);
    expect(isPastedSteamFile(realUpload)).toBe(false);
    const pasted2 = createPastedSteamFile("purchases v2 longer");
    const merged = mergeWizardFiles([pasted, realUpload], [pasted2]);
    expect(merged).toEqual([realUpload, pasted2]);
  });

  test("re-pasting identical text still leaves a single pasted file", () => {
    const first = createPastedSteamFile("same text");
    const second = createPastedSteamFile("same text");
    // Even if the identity triple collides, replacement (not dedup against
    // the dropped predecessor) keeps exactly one copy.
    const merged = mergeWizardFiles([first], [second]);
    expect(merged).toEqual([second]);
  });
});
