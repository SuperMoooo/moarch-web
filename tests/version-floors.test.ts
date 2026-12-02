import { describe, expect, it } from "vitest";

import { PACKAGE_VERSIONS, PNPM_VERSION, PRETTIER_VERSION } from "../src/package-versions.ts";
import { compareVersions, findVulnerableVersions } from "../src/version-floors.ts";

describe("the package table", () => {
  it("pins Prettier and its Tailwind plugin exactly", () => {
    expect(PACKAGE_VERSIONS["prettier"]?.range).toBe(PRETTIER_VERSION);
    expect(PACKAGE_VERSIONS["prettier-plugin-tailwindcss"]?.range).toMatch(/^\d+\.\d+\.\d+$/);
    expect(PNPM_VERSION).toMatch(/^11\.\d+\.\d+$/);
  });

  it("gives every other package a reviewed range", () => {
    for (const [name, version] of Object.entries(PACKAGE_VERSIONS)) {
      expect(version.range, name).toMatch(/^(\^|~)?\d+\.\d+\.\d+$/);
    }
  });
});

describe("comparing versions", () => {
  it("orders by major, minor and patch numerically", () => {
    expect(compareVersions("16.0.10", "16.0.9")).toBeGreaterThan(0);
    expect(compareVersions("15.5.9", "16.0.0")).toBeLessThan(0);
    expect(compareVersions("1.2.3", "1.2.3")).toBe(0);
  });

  it("orders a prerelease below its release, and prereleases by their identifiers", () => {
    expect(compareVersions("16.0.10-canary.3", "16.0.10")).toBeLessThan(0);
    expect(compareVersions("16.0.10", "16.0.10-canary.3")).toBeGreaterThan(0);
    expect(compareVersions("16.0.10-canary.3", "16.0.10-canary.12")).toBeLessThan(0);
    expect(compareVersions("1.0.0-alpha", "1.0.0-alpha.1")).toBeLessThan(0);
    expect(compareVersions("1.0.0-rc.1", "1.0.0-rc.1")).toBe(0);
  });
});

describe("known-vulnerability floors", () => {
  it("flags next below 16.0.10 on the 16.0 line, naming the safe version", () => {
    const findings = findVulnerableVersions(new Map([["next", "16.0.9"]]));

    expect(findings).toEqual([
      expect.objectContaining({ name: "next", resolved: "16.0.9", safe: "16.0.10" }),
    ]);
    expect(findings[0]?.advisory).toMatch(/CVE-/);
  });

  it("flags a prerelease of the safe version, which comes before the fix", () => {
    expect(findVulnerableVersions(new Map([["next", "16.0.10-canary.3"]]))).toEqual([
      expect.objectContaining({ name: "next", resolved: "16.0.10-canary.3", safe: "16.0.10" }),
    ]);
  });

  it("accepts the floor itself and later lines", () => {
    expect(findVulnerableVersions(new Map([["next", "16.0.10"]]))).toEqual([]);
    expect(findVulnerableVersions(new Map([["next", "16.4.6"]]))).toEqual([]);
  });

  it("checks each line against its own floor", () => {
    expect(findVulnerableVersions(new Map([["next", "15.5.8"]]))[0]?.safe).toBe("15.5.9");
  });

  it("ignores packages with no floor", () => {
    expect(findVulnerableVersions(new Map([["react", "19.0.0"]]))).toEqual([]);
  });
});
