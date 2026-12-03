import { ESLint } from "eslint";
import { describe, expect, it } from "vitest";

// Ultron's hardening runs park their proof tests under
// `docs/shield/<initiative>/proofs/<area>/` until a fix brief moves them back
// into `tests/`. `tsconfig.json` does not include `docs/`, so the type-aware
// lint would fail on them and turn `pnpm check` red; ESLint must skip that
// folder, and only that folder.
//
// The paths are `.ts` on purpose: ESLint 10 reports any file it has no config
// for (a `.md`, a `.txt`) as ignored, so only a `.ts` path tells a real ignore
// from a file ESLint would never lint anyway. Nothing is written to disk:
// `isPathIgnored` decides from the path alone.
const eslint = new ESLint();

describe("eslint ignores", () => {
  it("skips a proof test parked under an initiative's proofs folder", async () => {
    expect(
      await eslint.isPathIgnored("docs/shield/scaffold-hardening/proofs/A1/planted-shim.test.ts"),
    ).toBe(true);
  });

  it("still lints the test suite", async () => {
    expect(await eslint.isPathIgnored("tests/lint-ignores.test.ts")).toBe(false);
  });

  it("still lints a TypeScript file elsewhere under docs/", async () => {
    expect(await eslint.isPathIgnored("docs/shield/scaffold-hardening/notes.ts")).toBe(false);
  });
});
