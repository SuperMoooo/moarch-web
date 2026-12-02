// Known-vulnerability floors: for a release line of a package, the first
// version with the fix. `doctor` reads the versions the lockfile resolved and
// fails on any below its line's floor, because `^16.0.0` in `package.json`
// says nothing about what is actually installed.
//
// Add a floor per advisory, with its link, when one affects a package the
// templates use.

/** The fixed version for one release line (`16.0` → `16.0.10`). */
interface Floor {
  readonly line: string;
  readonly safe: string;
}

/** One advisory: the package, the release lines it hit, and where to read about it. */
interface Advisory {
  readonly name: string;
  readonly advisory: string;
  readonly floors: readonly Floor[];
}

/** A resolved version below its line's floor. */
export interface VulnerableVersion {
  readonly name: string;
  readonly resolved: string;
  readonly safe: string;
  readonly advisory: string;
}

const ADVISORIES: readonly Advisory[] = [
  {
    // React Server Components remote code execution (CVE-2025-66478, from
    // CVE-2025-55182), then the denial-of-service and source-exposure fixes
    // of 2025-12-11 (CVE-2025-55184, CVE-2025-55183, CVE-2025-67779).
    name: "next",
    advisory:
      "CVE-2025-66478, CVE-2025-55184, CVE-2025-55183, CVE-2025-67779: " +
      "https://nextjs.org/blog/security-update-2025-12-11",
    floors: [
      { line: "15.0", safe: "15.0.7" },
      { line: "15.1", safe: "15.1.11" },
      { line: "15.2", safe: "15.2.8" },
      { line: "15.3", safe: "15.3.8" },
      { line: "15.4", safe: "15.4.10" },
      { line: "15.5", safe: "15.5.9" },
      { line: "16.0", safe: "16.0.10" },
    ],
  },
];

function versionNumbers(version: string): number[] {
  const core = version.split(/[-+]/)[0] ?? version;
  return core.split(".").map((part) => Number.parseInt(part, 10) || 0);
}

/** The prerelease identifiers of [version] (`16.0.10-canary.3` → `canary`, `3`); build metadata is ignored. */
function prereleaseIdentifiers(version: string): string[] {
  const withoutBuild = version.split("+")[0] ?? version;
  const dash = withoutBuild.indexOf("-");
  return dash === -1 ? [] : withoutBuild.slice(dash + 1).split(".");
}

// Semantic Versioning's precedence (https://semver.org/#spec-item-11): numeric
// identifiers compare as numbers and sort before text ones, and a longer list
// wins when one is a prefix of the other.
function compareIdentifier(left: string, right: string): number {
  const isLeftNumeric = /^\d+$/.test(left);
  const isRightNumeric = /^\d+$/.test(right);
  if (isLeftNumeric && isRightNumeric) {
    return Number(left) - Number(right);
  }
  if (isLeftNumeric !== isRightNumeric) {
    return isLeftNumeric ? -1 : 1;
  }
  return left < right ? -1 : left > right ? 1 : 0;
}

function comparePrereleases(left: readonly string[], right: readonly string[]): number {
  // A release (no identifiers) comes after any of its prereleases, so
  // `16.0.10-canary.3` is still below a `16.0.10` floor: it predates the fix.
  if (left.length === 0 || right.length === 0) {
    return right.length - left.length;
  }
  for (let index = 0; index < Math.min(left.length, right.length); index += 1) {
    const difference = compareIdentifier(left[index] ?? "", right[index] ?? "");
    if (difference !== 0) {
      return difference;
    }
  }
  return left.length - right.length;
}

/** Negative when [left] is older than [right], zero when equal, positive when newer. */
export function compareVersions(left: string, right: string): number {
  const leftNumbers = versionNumbers(left);
  const rightNumbers = versionNumbers(right);
  for (let index = 0; index < 3; index += 1) {
    const difference = (leftNumbers[index] ?? 0) - (rightNumbers[index] ?? 0);
    if (difference !== 0) {
      return difference;
    }
  }
  return comparePrereleases(prereleaseIdentifiers(left), prereleaseIdentifiers(right));
}

function releaseLine(version: string): string {
  const [major = 0, minor = 0] = versionNumbers(version);
  return `${major}.${minor}`;
}

/** Every package in [resolved] (name → installed version) below its line's floor. */
export function findVulnerableVersions(resolved: ReadonlyMap<string, string>): VulnerableVersion[] {
  const findings: VulnerableVersion[] = [];
  for (const advisory of ADVISORIES) {
    const version = resolved.get(advisory.name);
    if (version === undefined) {
      continue;
    }
    const floor = advisory.floors.find((candidate) => candidate.line === releaseLine(version));
    if (floor !== undefined && compareVersions(version, floor.safe) < 0) {
      findings.push({
        name: advisory.name,
        resolved: version,
        safe: floor.safe,
        advisory: advisory.advisory,
      });
    }
  }
  return findings;
}
