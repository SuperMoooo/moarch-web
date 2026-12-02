// The light image's nginx settings and its API_URL check, at the fast level,
// so CI catches a regression that only `tests/scaffold/docker-desktop.test.ts`
// saw before (EDITH round 4, the test report's F3). That suite runs the real
// image but only on Docker Desktop, by hand; `docker.test.ts`, which CI runs on
// Linux, covers AC18 and AC19 only.
//
// - A missing asset's 404 must not be cached for a year (Vision's V3).
// - An https API_URL is named in the handshake and its certificate checked
//   (Vision's V4).
// - A request that timed out is never sent to the API's next address (V17).
// - API_URL may not carry nginx directives, and API_TIMEOUT_MS must be above
//   0 (Ultron's U17).
//
// nginx is not here, so the first three read the rendered config. The check
// script is plain POSIX sh, so it runs for real wherever an `sh` is on PATH.
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { defaultChecklist } from "../src/options.ts";
import { renderCatalog } from "../src/scaffold.ts";

/** The content of [path] in the light project `init --framework vite --all` writes. */
function lightFile(path: string): string {
  const files = renderCatalog({ name: "shop", framework: "vite", checklist: defaultChecklist() });
  const file = files.find((candidate) => candidate.path === path);
  if (file === undefined) {
    throw new Error(`The light project has no ${path}.`);
  }
  return file.content;
}

/** The body of the nginx `location <match> {` block, up to its closing brace. */
function locationBlock(config: string, match: string): string {
  const start = config.indexOf(`location ${match} {`);
  if (start === -1) {
    throw new Error(`nginx.conf.template has no location ${match}.`);
  }
  const end = config.indexOf("\n    }\n", start);
  return config.slice(start, end);
}

/** The directive lines named [name] in [block], without their indentation. */
function directives(block: string, name: string): string[] {
  return block
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.startsWith(`${name} `));
}

const FORWARDING_LOCATIONS = ["/api/", "= /health/ready"];

describe("the light image's nginx config", () => {
  it("caches a found asset for a year, but never a missing asset's 404", () => {
    const assets = locationBlock(lightFile("nginx.conf.template"), "/assets/");
    const cacheControl = directives(assets, "add_header").filter((line) =>
      line.startsWith("add_header Cache-Control"),
    );

    expect(cacheControl).toHaveLength(1);
    expect(cacheControl[0]).toContain("immutable");
    // `always` would put the header on the 404 too.
    expect(cacheControl[0]).not.toMatch(/\balways;$/);
  });

  it.each(FORWARDING_LOCATIONS)(
    "in location %s, names an https API's host in the handshake and checks its certificate",
    (match) => {
      const block = locationBlock(lightFile("nginx.conf.template"), match);

      expect(directives(block, "proxy_ssl_server_name")).toEqual(["proxy_ssl_server_name on;"]);
      expect(directives(block, "proxy_ssl_verify")).toEqual(["proxy_ssl_verify on;"]);
      expect(directives(block, "proxy_ssl_trusted_certificate")).toHaveLength(1);
      const depth = Number(/(\d+)/.exec(directives(block, "proxy_ssl_verify_depth")[0] ?? "")?.[1]);
      // nginx's default of 1 rejects a public chain with an intermediate.
      expect(depth).toBeGreaterThanOrEqual(2);
    },
  );

  it.each(FORWARDING_LOCATIONS)(
    "in location %s, never resends a timed-out request to the API's next address",
    (match) => {
      const block = locationBlock(lightFile("nginx.conf.template"), match);
      const nextUpstream = directives(block, "proxy_next_upstream");

      // nginx's default, with no directive, is `error timeout`.
      expect(nextUpstream).toHaveLength(1);
      expect(nextUpstream[0]).not.toMatch(/\btimeout\b/);
    },
  );
});

/** Whether an `sh` can be started here (Linux and macOS; Windows with Git's sh on PATH). */
function hasShell(): boolean {
  return spawnSync("sh", ["-c", "exit 0"]).status === 0;
}

interface CheckRun {
  readonly exitCode: number | null;
  readonly output: string;
}

/** Sources the rendered check with [environment], as nginx's entrypoint does, and prints what it exported. */
function runApiUrlCheck(environment: Readonly<Record<string, string>>): CheckRun {
  const folder = mkdtempSync(join(tmpdir(), "moarch-web-envsh-"));
  writeFileSync(
    join(folder, "check.envsh"),
    lightFile("docker-entrypoint.d/10-check-api-url.envsh"),
  );
  const run = spawnSync(
    "sh",
    ["-c", '. ./check.envsh && printf "%s|%s" "$API_URL" "$API_TIMEOUT_MS"'],
    {
      cwd: folder,
      encoding: "utf8",
      env: { PATH: process.env["PATH"] ?? "", ...environment },
    },
  );
  return { exitCode: run.status, output: `${run.stdout}${run.stderr}` };
}

describe.runIf(hasShell())("the light image's API_URL check", () => {
  it.each([
    ["no API_URL", {}, "API_URL"],
    ["an API_URL that is not http(s)", { API_URL: "ftp://api.example" }, "API_URL"],
    ["an API_URL with a path", { API_URL: "http://api.example/v1" }, "API_URL"],
    [
      "an API_URL that carries nginx directives",
      { API_URL: "http://127.0.0.1:9; return 200 pwned" },
      "API_URL",
    ],
    ["an API_URL with a newline", { API_URL: "http://127.0.0.1:9\nreturn 200" }, "API_URL"],
    [
      "an API_TIMEOUT_MS of 0",
      { API_URL: "http://127.0.0.1:9", API_TIMEOUT_MS: "0" },
      "API_TIMEOUT_MS",
    ],
    [
      "an API_TIMEOUT_MS of 000",
      { API_URL: "http://127.0.0.1:9", API_TIMEOUT_MS: "000" },
      "API_TIMEOUT_MS",
    ],
    [
      "an API_TIMEOUT_MS that is not a number",
      { API_URL: "http://127.0.0.1:9", API_TIMEOUT_MS: "1s" },
      "API_TIMEOUT_MS",
    ],
  ])("stops the container for %s, naming it", (_case, environment, named) => {
    const run = runApiUrlCheck(environment);

    expect(run.exitCode, run.output).not.toBe(0);
    expect(run.output).toContain(named);
    expect(run.output).not.toContain("|");
  });

  it.each([
    ["an origin with a port", "http://127.0.0.1:9", "http://127.0.0.1:9"],
    ["an https host name", "https://api.example.com:8443", "https://api.example.com:8443"],
    ["an IPv6 address", "http://[::1]:8000", "http://[::1]:8000"],
    ["a trailing slash, dropped", "http://api.example/", "http://api.example"],
  ])("accepts %s, with the timeout's default of 30000", (_case, apiUrl, exported) => {
    const run = runApiUrlCheck({ API_URL: apiUrl });

    expect(run.exitCode, run.output).toBe(0);
    expect(run.output).toBe(`${exported}|30000`);
  });
});
