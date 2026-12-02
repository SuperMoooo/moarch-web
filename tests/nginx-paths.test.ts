// Light's nginx refuses an API path that climbs with `.` or `..` (in any
// spelling) before forwarding it, the way src/server/forwarding.ts refuses it
// on medium and heavy. It must refuse no more than that: an encoded slash,
// dot or NUL inside a segment is the API's business, and medium and heavy
// forward `/api/v1/files/a%2Fb` (U27).
//
// The fast suite has no nginx, so this reads the regular expression out of
// the rendered config. It is case-insensitive (`~*`) and uses nothing that
// differs between nginx's PCRE and JavaScript. The Docker Desktop suite runs
// the same paths against the real image.
import { describe, expect, it } from "vitest";

import { defaultChecklist } from "../src/options.ts";
import { renderCatalog } from "../src/scaffold.ts";

/** The light project's nginx.conf.template, as `init --framework vite --all` writes it. */
function nginxConfig(): string {
  const files = renderCatalog({ name: "shop", framework: "vite", checklist: defaultChecklist() });
  const config = files.find((file) => file.path === "nginx.conf.template");
  if (config === undefined) {
    throw new Error("The light project has no nginx.conf.template.");
  }
  return config.content;
}

/** The patterns of every `if ($request_uri ~* "…")` in the config. */
function requestUriChecks(config: string): RegExp[] {
  return Array.from(
    config.matchAll(/if \(\$request_uri ~\* "([^"]+)"\)/g),
    (match) => new RegExp(match[1] ?? "", "i"),
  );
}

/** Whether nginx answers [path] with 400 before it reaches a location's proxy_pass. */
function isRefused(path: string): boolean {
  return requestUriChecks(nginxConfig()).some((check) => check.test(path));
}

describe("the API paths light's nginx refuses", () => {
  it("checks in the server, and again in each of the two forwarding locations", () => {
    expect(requestUriChecks(nginxConfig())).toHaveLength(3);
  });

  it.each([
    "/api/../x",
    "/api/./x",
    "/api/%2e%2e/x",
    "/api/%2E./x",
    "/api/..%2fx",
    "/api/v1/a%2F..%2Fx",
    "/api%2f..",
    "/api/x/..",
    "/api/x/.?q=1",
    "/api/a%5cb",
    "/api/a\\b",
    "/api/a%00b",
    "/health/ready/../../x",
  ])("refuses %s, which climbs or hides a separator", (path) => {
    expect(isRefused(path)).toBe(true);
  });

  it.each([
    "/api/v1/files/a%2Fb",
    "/api/v1/search/50%2E5",
    "/api/v1/notes/.hidden",
    "/api/v1/x...y",
    "/api/v1/x?path=../y",
    "/health/ready",
    "/files/a%2Fb",
  ])("forwards %s, as medium and heavy do", (path) => {
    expect(isRefused(path)).toBe(false);
  });
});
