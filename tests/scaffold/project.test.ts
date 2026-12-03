// One project made by the real CLI with every option ticked, on the framework
// this run covers, taken through what its owner would do: check, build, e2e,
// the lint rules, the API client scripts, the production server, and two
// features. On Windows its folder's path holds a space and an `&` (AC35).
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { readManifest } from "../../src/manifest.ts";
import { defaultChecklist } from "../../src/options.ts";
import { renderCatalog } from "../../src/scaffold.ts";
import { MOARCH_WEB_VERSION } from "../../src/version.ts";
import { ORDERS_API } from "../fixtures/orders-api.ts";
import { addBrowserFixtures } from "./fixtures.ts";
import {
  endsWithLoopback,
  errorCode,
  expectSecurityHeaders,
  firstScriptPath,
  send,
} from "./probes.ts";
import {
  FRAMEWORK,
  HAS_WEB_SERVER,
  STUB_OPENAPI,
  StubApi,
  freePort,
  moarchWeb,
  mustRun,
  projectEnvironment,
  run,
  runWithout,
  startServer,
  workspace,
  type RunningServer,
} from "./support.ts";

/** What `--all` ticks: every option ticked to begin with. */
const ALL_OPTIONS = [...defaultChecklist()];
let root = "";

/** Writes [files] into the project, runs [body], then removes them again. */
async function withFiles<T>(
  files: Readonly<Record<string, string>>,
  body: () => Promise<T>,
): Promise<T> {
  // mkdirSync returns the first folder it had to create, so the folders this
  // made (`src/features/alpha`) go away with the files.
  const createdFolders: string[] = [];
  for (const [path, content] of Object.entries(files)) {
    const created = mkdirSync(dirname(join(root, path)), { recursive: true });
    if (created !== undefined) {
      createdFolders.push(created);
    }
    writeFileSync(join(root, path), content);
  }
  try {
    return await body();
  } finally {
    for (const path of Object.keys(files)) {
      rmSync(join(root, path), { force: true });
    }
    for (const folder of createdFolders) {
      rmSync(folder, { recursive: true, force: true });
    }
  }
}

/** Runs [body] with the project's `.env` moved away, so no setting comes from it. */
async function withoutEnvFile<T>(body: () => Promise<T>): Promise<T> {
  renameSync(join(root, ".env"), join(root, ".env.aside"));
  try {
    return await body();
  } finally {
    renameSync(join(root, ".env.aside"), join(root, ".env"));
  }
}

beforeAll(async () => {
  const parent = workspace();
  const init = await moarchWeb(parent, ["init", "shop", "--framework", FRAMEWORK, "--all"]);
  expect(init.exitCode, init.output).toBe(0);
  root = join(parent, "shop");
  await mustRun(root, "pnpm", ["exec", "playwright", "install", "chromium"]);
});

describe(`a project made with --all on ${FRAMEWORK}`, () => {
  it("records every catalog file's hash, and none for what is generated later (AC10)", async () => {
    const manifest = readManifest(root);
    const catalogPaths = renderCatalog({
      name: "shop",
      framework: FRAMEWORK,
      checklist: new Set(ALL_OPTIONS),
    }).map((file) => file.path);

    expect(manifest).toMatchObject({
      name: "shop",
      framework: FRAMEWORK,
      features: [],
      generatedWith: MOARCH_WEB_VERSION,
    });
    expect([...manifest.options].sort()).toEqual([...ALL_OPTIONS].sort());
    expect(Object.keys(manifest.hashes).sort()).toEqual([...catalogPaths].sort());
    const generatedLater = Object.keys(manifest.hashes).filter(
      (path) =>
        path === "openapi.json" ||
        path === ".env" ||
        path.endsWith("routeTree.gen.ts") ||
        path.startsWith("src/lib/api/generated/"),
    );
    expect(generatedLater).toEqual([]);

    const doctor = await moarchWeb(root, ["doctor"]);
    expect(doctor.exitCode, doctor.output).toBe(0);
  });

  it("formats and lint-fixes a file the agent just edited (AC31's hook)", () => {
    const edited = join(root, "src/lib/hook-probe.ts");
    writeFileSync(edited, 'export function greet(): string {\n    let name = "x"; return  name}\n');
    try {
      const hook = spawnSync(process.execPath, [".claude/hooks/format-edited-file.mjs"], {
        cwd: root,
        input: JSON.stringify({ tool_input: { file_path: edited } }),
        encoding: "utf8",
        env: projectEnvironment(),
      });

      expect(hook.status, hook.stderr).toBe(0);
      expect(readFileSync(edited, "utf8")).toBe(
        'export function greet(): string {\n  const name = "x";\n  return name;\n}\n',
      );
    } finally {
      rmSync(edited);
    }
  });

  it("api:check passes on a fresh client and fails once a generated file is edited (AC32)", async () => {
    await mustRun(root, "pnpm", ["api:check"]);
    const generatedFile = join(root, "src/lib/api/generated/sdk.gen.ts");
    const generated = readFileSync(generatedFile, "utf8");

    writeFileSync(generatedFile, `${generated}\n// edited by hand\n`);
    const edited = await run(root, "pnpm", ["api:check"]);
    writeFileSync(generatedFile, generated);

    expect(edited.exitCode).not.toBe(0);
    await mustRun(root, "pnpm", ["api:check"]);
  });

  it("api:pull writes the API's /openapi.json into openapi.json (AC32)", async () => {
    const stub = new StubApi();
    const apiUrl = await stub.start();
    const description = readFileSync(join(root, "openapi.json"), "utf8");
    try {
      await mustRun(root, "pnpm", ["api:pull"], { API_URL: apiUrl });

      expect(JSON.parse(readFileSync(join(root, "openapi.json"), "utf8"))).toEqual(STUB_OPENAPI);
    } finally {
      writeFileSync(join(root, "openapi.json"), description);
      await stub.stop();
    }
  });

  const RETURN_TYPE = "explicit-function-return-type";
  const BOUNDARIES = "project/feature-boundaries";
  const ALPHA_FEATURE = { "src/features/alpha/index.ts": "export const alpha = 1;\n" };
  const lintFailures: readonly { name: string; files: Record<string, string>; reported: string }[] =
    [
      {
        name: "an `any`",
        files: { "src/lib/lint-probe.ts": "export const count: any = 1;\n" },
        reported: "no-explicit-any",
      },
      {
        name: "dangerouslySetInnerHTML",
        files: {
          "src/components/lint-probe.tsx": `import type { ReactElement } from "react";

export function Probe(): ReactElement {
  return <div dangerouslySetInnerHTML={{ __html: "<b>bold</b>" }} />;
}
`,
        },
        reported: "dangerouslySetInnerHTML injects HTML",
      },
      {
        name: "one feature importing another",
        files: {
          ...ALPHA_FEATURE,
          "src/features/beta/index.ts":
            'import { alpha } from "@/features/alpha";\n\nexport const beta = alpha + 1;\n',
        },
        reported: BOUNDARIES,
      },
      {
        name: "a shared component importing a feature",
        files: {
          ...ALPHA_FEATURE,
          "src/components/lint-probe.ts":
            'import { alpha } from "@/features/alpha";\n\nexport const probe = alpha;\n',
        },
        reported: BOUNDARIES,
      },
      {
        name: "an `ml-4` class",
        files: {
          "src/components/lint-probe.tsx": `import type { ReactElement } from "react";

export function Probe(): ReactElement {
  return <div className="ml-4" />;
}
`,
        },
        reported: "direction-neutral class",
      },
      {
        name: "an exported function with no return type",
        files: {
          "src/lib/lint-probe.ts":
            "export function double(value: number) {\n  return value * 2;\n}\n",
        },
        reported: RETURN_TYPE,
      },
      {
        name: "a private function with no return type",
        files: {
          "src/lib/lint-probe.ts":
            "function double(value: number) {\n  return value * 2;\n}\n\nexport const four: number = double(2);\n",
        },
        reported: RETURN_TYPE,
      },
      {
        name: "a function with no return type in a plain JavaScript module",
        files: {
          "scripts/lint-probe.mjs": "export function double(value) {\n  return value * 2;\n}\n",
        },
        reported: RETURN_TYPE,
      },
    ];

  it.each(lintFailures)("pnpm lint fails on $name (AC22)", async ({ files, reported }) => {
    const lint = await withFiles(files, () => run(root, "pnpm", ["lint"]));

    expect(lint.exitCode).not.toBe(0);
    expect(lint.output).toContain(reported);
  });

  it("pnpm lint accepts a callback typed by where it is passed (AC22)", async () => {
    const files = {
      "src/lib/lint-probe.ts":
        "export const doubled: number[] = [1, 2].map((value) => value * 2);\n",
    };

    const lint = await withFiles(files, () => run(root, "pnpm", ["lint"]));

    expect(lint.exitCode, lint.output).toBe(0);
  });

  it("passes check, builds with no API_URL, and passes e2e with the browser fixtures (AC2, AC21, AC23, AC24)", async () => {
    addBrowserFixtures(root, FRAMEWORK);
    await mustRun(root, "pnpm", ["exec", "prettier", "--write", "src", "e2e"]);

    await mustRun(root, "pnpm", ["check"]);
    await withoutEnvFile(() => mustRun(root, "pnpm", ["build"]));
    // As CI runs it: its own fresh server, one browser at a time.
    await mustRun(root, "pnpm", ["e2e"], { CI: "1" });
  });
});

describe.runIf(HAS_WEB_SERVER)(`the ${FRAMEWORK} production server`, () => {
  const stub = new StubApi();
  let server: RunningServer;
  let appOrigin = "";

  async function startAgainst(apiUrl: string): Promise<RunningServer> {
    const port = await freePort();
    appOrigin = `http://localhost:${String(port)}`;
    return startServer(root, port, {
      API_URL: apiUrl,
      APP_ORIGIN: appOrigin,
      API_TIMEOUT_MS: "1000",
    });
  }

  function receivedSince(count: number): string[] {
    return stub.received.slice(count).map((request) => request.url);
  }

  beforeAll(async () => {
    server = await startAgainst(await stub.start());
  });

  afterAll(async () => {
    await server.stop();
    await stub.stop();
  });

  it("puts the security headers on every kind of response, with a new nonce each time (AC19)", async () => {
    const home = await send(server.url, { path: "/" });
    const homeAgain = await send(server.url, { path: "/" });
    const missing = await send(server.url, { path: "/no-such-page" });
    const broken = await send(server.url, { path: "/broken" });
    const script = await send(server.url, { path: firstScriptPath(home) });
    const forwarded = await send(server.url, { path: "/api/v1/ping" });

    expect(missing.status).toBe(404);
    expect([home.status, broken.status, script.status, forwarded.status]).toEqual([
      200, 200, 200, 200,
    ]);
    const nonces = [home, homeAgain, missing, broken].map((page) =>
      expectSecurityHeaders(page, "nonce"),
    );
    expect(new Set(nonces).size).toBe(nonces.length);
    expectSecurityHeaders(script, "nonce or self");
    expectSecurityHeaders(forwarded, "nonce or self");
  });

  it("keeps every page that carries a nonce out of shared caches", async () => {
    const pages = await Promise.all(
      ["/", "/no-such-page", "/broken"].map((path) => send(server.url, { path })),
    );

    for (const page of pages) {
      const cacheControl = page.headers["cache-control"] ?? "";
      expect(cacheControl).toContain("private");
      expect(cacheControl).toContain("no-store");
    }
  });

  it("forwards /api/… and /health/ready, and nothing else (AC17)", async () => {
    const before = stub.received.length;

    const ping = await send(server.url, { path: "/api/v1/ping" });
    const ready = await send(server.url, { path: "/health/ready" });
    await send(server.url, { path: "/health" });

    expect([ping.status, ready.status]).toEqual([200, 200]);
    expect(receivedSince(before)).toEqual(["/api/v1/ping", "/health/ready"]);
  });

  it.each(["/api/../x", "/api/%2e%2e/x", "/api/..%2fx"])(
    "refuses %s with 400, and sends nothing outside /api/ (AC17)",
    async (path) => {
      const before = stub.received.length;

      const answer = await send(server.url, { path });

      expect(answer.status).toBe(400);
      expect(receivedSince(before).filter((url) => !url.startsWith("/api/"))).toEqual([]);
    },
  );

  it("drops Cookie and unknown headers, and appends the client to X-Forwarded-For (AC17)", async () => {
    const before = stub.received.length;

    await send(server.url, {
      path: "/api/v1/ping",
      headers: { Cookie: "session=1", "X-Evil": "1", "X-Forwarded-For": "203.0.113.7" },
    });

    const [request] = stub.received.slice(before);
    expect(request?.headers.cookie).toBeUndefined();
    expect(request?.headers["x-evil"]).toBeUndefined();
    const forwardedFor = String(request?.headers["x-forwarded-for"]);
    expect(forwardedFor.startsWith("203.0.113.7,")).toBe(true);
    expect(endsWithLoopback(forwardedFor), forwardedFor).toBe(true);
  });

  it("tells the API the host the app was reached at, not a fixed one (U5)", async () => {
    const before = stub.received.length;

    await send(server.url, { path: "/api/v1/ping", headers: { Host: "shop.example:3200" } });

    const [request] = stub.received.slice(before);
    expect(request?.headers["x-forwarded-host"]).toBe("shop.example:3200");
  });

  it("tells the API the protocol the app was reached by, not one the client claims (U25)", async () => {
    const before = stub.received.length;

    await send(server.url, { path: "/api/v1/ping", headers: { "X-Forwarded-Proto": "https" } });

    const [request] = stub.received.slice(before);
    expect(request?.headers["x-forwarded-proto"]).toBe("http");
  });

  it.each([false, true])(
    "answers an 11 MB body with 413 in the error shape, chunked: %s (AC17)",
    async (chunked) => {
      const answer = await send(server.url, {
        method: "POST",
        path: "/api/v1/upload",
        headers: { Origin: appOrigin, "Content-Type": "application/octet-stream" },
        body: Buffer.alloc(11 * 1024 * 1024),
        chunked,
      });

      expect(answer.status).toBe(413);
      expect(errorCode(answer)).toBe("payload_too_large");
    },
  );

  it("answers an API slower than API_TIMEOUT_MS with 504 api_timeout (AC17)", async () => {
    const answer = await send(server.url, { path: "/api/v1/slow" });

    expect(answer.status).toBe(504);
    expect(errorCode(answer)).toBe("api_timeout");
  });

  it.each([
    ["from another site", { Origin: "https://evil.example" }],
    ["with no Origin", {}],
    ["with Origin null", { Origin: "null" }],
    [
      "from another site, claiming its host",
      { Origin: "https://evil.example", "X-Forwarded-Host": "evil.example" },
    ],
  ])(
    "refuses a write %s with 403 forbidden_origin (AC20)",
    async (_case, headers: Record<string, string>) => {
      const before = stub.received.length;

      const answer = await send(server.url, { method: "POST", path: "/api/v1/x", headers });

      expect(answer.status).toBe(403);
      expect(errorCode(answer)).toBe("forbidden_origin");
      expect(receivedSince(before)).toEqual([]);
    },
  );

  it.each([
    ["from the app", {}],
    ["from the app, with a forwarded host", { "X-Forwarded-Host": "evil.example" }],
  ])("forwards a write %s (AC20)", async (_case, headers: Record<string, string>) => {
    const before = stub.received.length;

    const answer = await send(server.url, {
      method: "POST",
      path: "/api/v1/x",
      headers: { Origin: appOrigin, ...headers },
    });

    expect(answer.status).toBe(200);
    expect(receivedSince(before)).toEqual(["/api/v1/x"]);
  });

  it("answers a stopped API with 502 api_unreachable, then reaches a new API_URL with no rebuild (AC17)", async () => {
    await stub.stop();
    const unreachable = await send(server.url, { path: "/api/v1/ping" });
    expect(unreachable.status).toBe(502);
    expect(errorCode(unreachable)).toBe("api_unreachable");

    await server.stop();
    const secondStub = new StubApi();
    server = await startAgainst(await secondStub.start());
    try {
      const ping = await send(server.url, { path: "/api/v1/ping" });

      expect(ping.status).toBe(200);
      expect(secondStub.received.map((request) => request.url)).toEqual(["/api/v1/ping"]);
    } finally {
      await secondStub.stop();
    }
  });

  it("refuses to start without API_URL, naming it (AC21)", async () => {
    const started = await withoutEnvFile(() =>
      runWithout(root, "pnpm", ["start"], ["API_URL"], 60_000),
    );

    expect(started.timedOut).toBe(false);
    expect(started.exitCode).not.toBe(0);
    expect(started.output).toContain("API_URL");
  });

  it("fails the build when a browser component imports the server-only config (AC21)", async () => {
    const leak =
      FRAMEWORK === "next"
        ? {
            "src/app/leak/page.tsx": `"use client";

import type { ReactElement } from "react";

import { serverConfig } from "@/config/server-config";

export default function LeakPage(): ReactElement {
  return <p>{serverConfig().apiUrl}</p>;
}
`,
          }
        : {
            "src/routes/leak.tsx": `import { createFileRoute } from "@tanstack/react-router";
import type { ReactElement } from "react";

import { serverConfig } from "@/config/server-config";

function LeakPage(): ReactElement {
  return <p>{serverConfig().apiUrl}</p>;
}

export const Route = createFileRoute("/leak")({ component: LeakPage });
`,
          };

    const build = await withFiles(leak, () => run(root, "pnpm", ["build"]));

    expect(build.exitCode).not.toBe(0);
    expect(build.output).toMatch(/server-only|server-config/);
  });
});

describe(`create feature on ${FRAMEWORK}`, () => {
  const routeFile =
    FRAMEWORK === "next" ? "src/app/orders/page.tsx" : "src/routes/orders/index.tsx";

  it("writes the orders feature from the API description, which then passes check and build (AC25)", async () => {
    writeFileSync(join(root, "openapi.json"), `${JSON.stringify(ORDERS_API, null, 2)}\n`);

    const create = await moarchWeb(root, ["create", "feature", "orders"]);

    expect(create.exitCode, create.output).toBe(0);
    for (const path of [
      routeFile,
      "src/features/orders/api/orders-queries.ts",
      "src/features/orders/components/orders-page.tsx",
      "src/features/orders/components/orders-page.test.tsx",
      "src/testing/handlers/orders.ts",
    ]) {
      expect(existsSync(join(root, path)), path).toBe(true);
    }
    expect(readFileSync(join(root, "src/components/layout/nav-links.ts"), "utf8")).toContain(
      'to: "/orders"',
    );
    await mustRun(root, "pnpm", ["check"]);
    await mustRun(root, "pnpm", ["build"]);
  });

  it("shows the example order in the feature's own test (AC25)", async () => {
    const test = await mustRun(root, "pnpm", ["exec", "vitest", "run", "src/features/orders"]);

    expect(test).toMatch(/Tests\s+\d+ passed/);
    expect(
      readFileSync(join(root, "src/features/orders/components/orders-page.test.tsx"), "utf8"),
    ).toMatch(/findAllByRole\(\s*"cell",\s*\{\s*name:\s*"[^"]+"/);
  });

  it("writes a page with no api/ folder for a feature no operation is tagged with (AC26)", async () => {
    const create = await moarchWeb(root, ["create", "feature", "reports"]);

    expect(create.exitCode, create.output).toBe(0);
    expect(create.output).toContain("No operations are tagged");
    expect(create.output).toContain("reports");
    expect(existsSync(join(root, "src/features/reports/api"))).toBe(false);
    await mustRun(root, "pnpm", ["check"]);
  });
});
