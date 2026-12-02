import { describe, expect, it } from "vitest";

import {
  CHECKLIST,
  FRAMEWORKS,
  allChecklistCombinations,
  isFramework,
  parseFramework,
} from "../src/options.ts";

describe("frameworks", () => {
  it("are light, medium and heavy, in that order", () => {
    expect(FRAMEWORKS.map((framework) => framework.id)).toEqual(["vite", "start", "next"]);
  });

  it("parses only vite, start and next", () => {
    expect(parseFramework("start")).toBe("start");
    expect(parseFramework("remix")).toBeUndefined();
    expect(isFramework("next")).toBe(true);
    expect(isFramework("Next")).toBe(false);
  });
});

describe("the checklist", () => {
  it("has the six options, every one ticked to begin with", () => {
    expect(CHECKLIST.map((option) => option.id)).toEqual([
      "ci",
      "docker",
      "git-hooks",
      "ai",
      "e2e",
      "shadcn",
    ]);
    expect(CHECKLIST.every((option) => option.ticked)).toBe(true);
  });

  it("has 64 combinations", () => {
    const combinations = allChecklistCombinations();
    expect(combinations).toHaveLength(64);
    expect(new Set(combinations.map((ids) => [...ids].sort().join(","))).size).toBe(64);
  });
});
