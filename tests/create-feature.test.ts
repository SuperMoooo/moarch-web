import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";

import ts from "typescript";
import { describe, expect, it } from "vitest";

import { runCreateFeature, type CreateFeatureRequest } from "../src/commands/create-feature.ts";
import { runInit } from "../src/commands/init.ts";
import { MANIFEST_FILE, readManifest } from "../src/manifest.ts";
import { FEATURE_NAME_RULE } from "../src/naming.ts";
import type { Framework } from "../src/options.ts";
import { RecordedOutput } from "../src/output.ts";
import { RecordingRunner, noTerminal, outsideAnyRepository } from "./fakes.ts";
import { ORDERS_API } from "./fixtures/orders-api.ts";

/** A project made by `init --no-install`, with [openapi] as its API description. */
async function project(
  framework: Framework = "vite",
  openapi: unknown = ORDERS_API,
): Promise<string> {
  const cwd = mkdtempSync(join(tmpdir(), "moarch-web-feature-"));
  await runInit(
    { name: "shop", framework, all: true, dryRun: false, install: false },
    {
      cwd,
      output: new RecordedOutput(),
      runner: new RecordingRunner(outsideAnyRepository),
      terminal: noTerminal,
    },
  );
  const root = join(cwd, "shop");
  writeFileSync(join(root, "openapi.json"), JSON.stringify(openapi));
  return root;
}

interface Run {
  readonly exitCode: number;
  readonly output: string;
  readonly runner: RecordingRunner;
}

async function createFeature(
  root: string,
  name: string,
  overrides: Partial<CreateFeatureRequest> = {},
): Promise<Run> {
  const output = new RecordedOutput();
  const runner = new RecordingRunner();
  const exitCode = await runCreateFeature(
    { name, project: undefined, dryRun: false, ...overrides },
    { cwd: root, output, runner },
  );
  return { exitCode, output: output.text, runner };
}

/** Every file under [root] with its content, to prove a refusal changed nothing. */
function snapshot(root: string): Map<string, string> {
  const files = new Map<string, string>();
  for (const entry of readdirSync(root, { recursive: true, withFileTypes: true })) {
    if (entry.isFile()) {
      const path = join(entry.parentPath, entry.name);
      files.set(relative(root, path), readFileSync(path, "utf8"));
    }
  }
  return files;
}

function read(root: string, path: string): string {
  return readFileSync(join(root, path), "utf8");
}

describe("create feature orders (AC25)", () => {
  it("writes the route, the feature with its api/, its test, the mock API and the nav link", async () => {
    const root = await project("vite");

    const run = await createFeature(root, "orders");

    expect(run.exitCode).toBe(0);
    for (const path of [
      "src/routes/orders/index.tsx",
      "src/features/orders/components/orders-page.tsx",
      "src/features/orders/components/orders-page.test.tsx",
      "src/features/orders/api/orders-queries.ts",
      "src/testing/handlers/orders.ts",
    ]) {
      expect(existsSync(join(root, path)), path).toBe(true);
    }
    expect(read(root, "src/components/layout/nav-links.ts")).toContain(
      '{ to: "/orders", label: "Orders" },\n  // moarch:nav',
    );
    const handlers = read(root, "src/testing/handlers/index.ts");
    expect(handlers).toContain(
      'import { ordersHandlers } from "./orders";\n// moarch:handler-imports',
    );
    expect(handlers).toContain("...ordersHandlers,\n  // moarch:handlers");
    expect(readManifest(root).features).toEqual(["orders"]);
  });

  it("wraps each generated function: a query per read, a mutation per write", async () => {
    const root = await project("vite");

    await createFeature(root, "orders");

    const queries = read(root, "src/features/orders/api/orders-queries.ts");
    expect(queries).toContain("export function useListOrdersApiV1OrdersGet(");
    expect(queries).toContain("export function useReadOrderApiV1OrdersOrderIdGet(");
    expect(queries).toContain("export function useCreateOrderApiV1OrdersPostMutation(");
  });

  it("lists the page's items with the first listable GET, and mocks it with an example", async () => {
    const root = await project("vite");

    await createFeature(root, "orders");

    const page = read(root, "src/features/orders/components/orders-page.tsx");
    expect(page).toContain("useListOrdersApiV1OrdersGet()");
    expect(page).toContain("query.data.items.map");
    const mock = read(root, "src/testing/handlers/orders.ts");
    expect(mock).toContain('http.get("/api/v1/orders"');
    expect(mock).toContain('"total": 1');
  });

  it("writes Next's page under src/app on heavy", async () => {
    const root = await project("next");

    const run = await createFeature(root, "orders");

    expect(run.exitCode).toBe(0);
    expect(existsSync(join(root, "src/app/orders/page.tsx"))).toBe(true);
    expect(read(root, "src/features/orders/components/orders-page.tsx")).toMatch(/^"use client";/);
  });

  it("generates the client and the routes, then formats what it wrote, when installed", async () => {
    const root = await project("start");
    mkdirSync(join(root, "node_modules"));

    const run = await createFeature(root, "orders");

    expect(run.runner.commandLines.slice(0, 2)).toEqual(["pnpm api:generate", "pnpm routes"]);
    expect(run.runner.commandLines[2]).toMatch(/^pnpm exec prettier --write /);
    expect(run.runner.commandLines[2]).toContain("src/features/orders/components/orders-page.tsx");
  });

  it("starts no process before the project is installed", async () => {
    const root = await project("vite");

    const run = await createFeature(root, "orders");

    expect(run.runner.started).toEqual([]);
    expect(run.output).toContain("pnpm install");
  });
});

describe("create feature with no operations (AC26)", () => {
  it("writes a page with no api/ folder and says no operation was tagged", async () => {
    const root = await project("vite");

    const run = await createFeature(root, "reports");

    expect(run.exitCode).toBe(0);
    expect(existsSync(join(root, "src/features/reports/components/reports-page.tsx"))).toBe(true);
    expect(existsSync(join(root, "src/features/reports/api"))).toBe(false);
    expect(run.output).toContain("No operations are tagged reports");
  });
});

describe("what create feature refuses (AC27)", () => {
  it.each([
    ["Orders", FEATURE_NAME_RULE],
    ["api", "reserved"],
    ["health", "reserved"],
    ["assets", "reserved"],
  ])("refuses the name %s, saying why, and writes nothing", async (name, reason) => {
    const root = await project();
    const before = snapshot(root);

    const run = await createFeature(root, name);

    expect(run.exitCode).toBe(1);
    expect(run.output).toContain(reason);
    expect(snapshot(root)).toEqual(before);
  });

  it("refuses a feature that already exists", async () => {
    const root = await project();
    await createFeature(root, "orders");
    const before = snapshot(root);

    const run = await createFeature(root, "orders");

    expect(run.exitCode).toBe(1);
    expect(run.output).toContain("already exists");
    expect(snapshot(root)).toEqual(before);
  });

  // `orders2` and `orders-2` are both `orders2Handlers` in code (U21).
  it.each([
    ["orders2", "orders-2"],
    ["a-1b", "a1b"],
  ])("refuses %s's twin %s, whose code names would be the same", async (existing, twin) => {
    const root = await project();
    await createFeature(root, existing);
    const before = snapshot(root);

    const run = await createFeature(root, twin);

    expect(run.exitCode).toBe(1);
    expect(run.output).toContain(existing);
    expect(snapshot(root)).toEqual(before);
  });

  it("refuses a folder with no .moarch-web.yaml", async () => {
    const root = mkdtempSync(join(tmpdir(), "moarch-web-feature-"));

    const run = await createFeature(root, "orders");

    expect(run.exitCode).toBe(1);
    expect(run.output).toContain(MANIFEST_FILE);
    expect(snapshot(root).size).toBe(0);
  });

  it("refuses an unreadable .moarch-web.yaml", async () => {
    const root = await project();
    writeFileSync(join(root, MANIFEST_FILE), "framework: [");
    const before = snapshot(root);

    const run = await createFeature(root, "orders");

    expect(run.exitCode).toBe(1);
    expect(run.output).toContain(MANIFEST_FILE);
    expect(snapshot(root)).toEqual(before);
  });

  it.each([
    ["missing", undefined],
    ["not an API description", "{}"],
  ])("refuses an openapi.json that is %s, saying to run pnpm api:pull", async (_case, content) => {
    const root = await project();
    if (content === undefined) {
      rmSync(join(root, "openapi.json"));
    } else {
      writeFileSync(join(root, "openapi.json"), content);
    }
    const before = snapshot(root);

    const run = await createFeature(root, "orders");

    expect(run.exitCode).toBe(1);
    expect(run.output).toContain("pnpm api:pull");
    expect(snapshot(root)).toEqual(before);
  });

  it("refuses when the nav anchor is gone, naming the file, the anchor and the line to restore", async () => {
    const root = await project();
    const navLinks = join(root, "src/components/layout/nav-links.ts");
    writeFileSync(navLinks, readFileSync(navLinks, "utf8").replace("  // moarch:nav\n", ""));
    const before = snapshot(root);

    const run = await createFeature(root, "orders");

    expect(run.exitCode).toBe(1);
    expect(run.output).toContain("src/components/layout/nav-links.ts");
    expect(run.output).toContain("// moarch:nav");
    expect(snapshot(root)).toEqual(before);
  });
});

describe("dry run", () => {
  it("prints the files and the lines it would add, and writes nothing", async () => {
    const root = await project();
    const before = snapshot(root);

    const run = await createFeature(root, "orders", { dryRun: true });

    expect(run.exitCode).toBe(0);
    expect(run.output).toContain("src/features/orders/components/orders-page.tsx");
    expect(run.output).toContain("src/components/layout/nav-links.ts");
    expect(snapshot(root)).toEqual(before);
  });
});

// Text an attacker could put in an API description, each piece marked so a
// test can find where it ends up.
const HOSTILE = "PWNED */ ` ${PWNED} \" ' \n </script>   PWNED";

const HOSTILE_API = {
  openapi: "3.1.0",
  paths: {
    "/api/v1/evil": {
      get: {
        tags: ["evil"],
        operationId: `list${HOSTILE}`,
        summary: HOSTILE,
        description: HOSTILE,
        responses: {
          "200": {
            description: HOSTILE,
            content: {
              "application/json": {
                schema: {
                  type: "array",
                  items: {
                    type: "object",
                    required: [HOSTILE, "kind"],
                    properties: {
                      [HOSTILE]: { type: "string" },
                      kind: { type: "string", enum: [HOSTILE] },
                    },
                  },
                },
              },
            },
          },
        },
      },
      post: { tags: ["evil"], operationId: "*/", responses: {} },
    },
  },
};

/** Every place [marker] appears in [source] outside a string literal. */
function markersOutsideStrings(source: string, fileName: string, marker: string): string[] {
  const scanner = ts.createScanner(
    ts.ScriptTarget.Latest,
    false,
    fileName.endsWith(".tsx") ? ts.LanguageVariant.JSX : ts.LanguageVariant.Standard,
    source,
  );
  const found: string[] = [];
  for (let token = scanner.scan(); token !== ts.SyntaxKind.EndOfFileToken; token = scanner.scan()) {
    const isString =
      token === ts.SyntaxKind.StringLiteral ||
      token === ts.SyntaxKind.NoSubstitutionTemplateLiteral;
    if (!isString && scanner.getTokenText().includes(marker)) {
      found.push(scanner.getTokenText());
    }
  }
  return found;
}

describe("an API description that is not trusted (AC28)", () => {
  it("only ever reaches the feature's files inside string literals, which parse", async () => {
    const root = await project("vite", HOSTILE_API);

    const run = await createFeature(root, "evil");

    expect(run.exitCode).toBe(0);
    const featureFiles = [
      "src/routes/evil/index.tsx",
      "src/features/evil/components/evil-page.tsx",
      "src/features/evil/components/evil-page.test.tsx",
      "src/features/evil/api/evil-queries.ts",
      "src/testing/handlers/evil.ts",
    ];
    for (const path of featureFiles) {
      const source = read(root, path);
      const parsed = ts.transpileModule(source, {
        fileName: path,
        reportDiagnostics: true,
        compilerOptions: { jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 },
      });
      expect(parsed.diagnostics ?? [], path).toEqual([]);
      expect(markersOutsideStrings(source, path, "PWNED"), path).toEqual([]);
    }
    expect(read(root, "src/features/evil/components/evil-page.tsx")).toContain("PWNED");
  });

  it("skips an operation whose derived name is not valid, with a warning", async () => {
    const root = await project("vite", HOSTILE_API);

    const run = await createFeature(root, "evil");

    expect(run.output).toContain("Skipped POST /api/v1/evil");
    expect(read(root, "src/features/evil/api/evil-queries.ts")).not.toContain("Mutation");
  });
});

describe("an API description that is not trusted, on every framework (AC28)", () => {
  it.each([
    ["start", "src/routes/evil/index.tsx"],
    ["next", "src/app/evil/page.tsx"],
  ] as const)(
    "on %s only ever reaches the feature's files inside string literals, which parse",
    async (framework, routeFile) => {
      const root = await project(framework, HOSTILE_API);

      const run = await createFeature(root, "evil");

      expect(run.exitCode).toBe(0);
      const featureFiles = [
        routeFile,
        "src/features/evil/components/evil-page.tsx",
        "src/features/evil/components/evil-page.test.tsx",
        "src/features/evil/api/evil-queries.ts",
        "src/testing/handlers/evil.ts",
      ];
      for (const path of featureFiles) {
        const source = read(root, path);
        const parsed = ts.transpileModule(source, {
          fileName: path,
          reportDiagnostics: true,
          compilerOptions: { jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 },
        });
        expect(parsed.diagnostics ?? [], path).toEqual([]);
        expect(markersOutsideStrings(source, path, "PWNED"), path).toEqual([]);
      }
      expect(run.output).toContain("Skipped POST /api/v1/evil");
    },
  );
});

/** An API whose operations are tagged `clash`, named by [operationIds] in the order given. */
function clashingApi(operationIds: readonly string[]): unknown {
  const paths: Record<string, unknown> = {};
  operationIds.forEach((operationId, index) => {
    paths[`/api/v1/clash${String(index)}`] = {
      get: { tags: ["clash"], operationId, responses: {} },
    };
  });
  return { openapi: "3.1.0", info: { title: "Clash", version: "1.0.0" }, paths };
}

describe("names the feature's own files would declare twice (U4)", () => {
  it("skips an operation whose function name another operation already took", async () => {
    const root = await project("vite", clashingApi(["list_orders", "listOrders"]));

    const run = await createFeature(root, "clash");

    expect(run.exitCode).toBe(0);
    expect(run.output).toContain("Skipped GET /api/v1/clash1");
    const queries = read(root, "src/features/clash/api/clash-queries.ts");
    expect(queries.match(/^ {2}listOrders,$/gm)).toHaveLength(1);
    expect(queries.match(/export function useListOrders\(/g)).toHaveLength(1);
  });

  // `options` and `queryClient` are the hooks' own parameter and local (U22).
  it.each(["use_query", "use_mutation", "use_query_client", "call_sdk", "options", "query_client"])(
    "skips an operation named %s, which the hooks file already imports or declares",
    async (operationId) => {
      const root = await project("vite", clashingApi([operationId]));

      const run = await createFeature(root, "clash");

      expect(run.exitCode).toBe(0);
      expect(run.output).toContain("Skipped GET /api/v1/clash0");
      expect(run.output).toContain("already");
    },
  );

  it("imports a name hey-api reserves with its underscore, and names the hook without it (U19)", async () => {
    const root = await project("vite", clashingApi(["history"]));

    const run = await createFeature(root, "clash");

    expect(run.exitCode).toBe(0);
    const queries = read(root, "src/features/clash/api/clash-queries.ts");
    expect(queries).toMatch(/^ {2}history_,$/m);
    expect(queries).toContain("export function useHistory(");
    expect(queries).toContain("type HistoryAnswer =");
  });

  it("skips an operation whose hook would be named like another operation's function", async () => {
    const root = await project("vite", clashingApi(["listOrders", "useListOrders"]));

    const run = await createFeature(root, "clash");

    expect(run.output).toContain("Skipped GET /api/v1/clash1");
    expect(read(root, "src/features/clash/api/clash-queries.ts")).not.toMatch(
      /^ {2}useListOrders,$/m,
    );
  });
});

describe("a project file create feature needs is gone (U6)", () => {
  it("names the file and the anchor to restore, without a stack trace, when the anchor file is missing", async () => {
    const root = await project();
    rmSync(join(root, "src/components/layout/nav-links.ts"));
    const before = snapshot(root);

    const run = await createFeature(root, "orders");

    expect(run.exitCode).toBe(1);
    expect(run.output).toContain("src/components/layout/nav-links.ts");
    expect(run.output).toContain("// moarch:nav");
    expect(run.output).not.toContain("ENOENT");
    expect(snapshot(root)).toEqual(before);
  });

  it("names a folder that sits where an anchor file should be, without a stack trace (U24)", async () => {
    const root = await project();
    rmSync(join(root, "src/components/layout/nav-links.ts"));
    mkdirSync(join(root, "src/components/layout/nav-links.ts"));
    const before = snapshot(root);

    const run = await createFeature(root, "orders");

    expect(run.exitCode).toBe(1);
    expect(run.output).toContain("nav-links.ts is a folder");
    expect(run.output).not.toMatch(/\s+at .*\.(ts|js)/);
    expect(snapshot(root)).toEqual(before);
  });

  it("leaves nothing half written when the manifest cannot be written (U23)", async () => {
    const root = await project();
    const before = snapshot(root);
    // A read-only manifest, as `attrib +R` or a checkout without write access leaves it.
    chmodSync(join(root, MANIFEST_FILE), 0o444);

    const run = await createFeature(root, "orders");
    chmodSync(join(root, MANIFEST_FILE), 0o644);

    expect(run.exitCode).toBe(1);
    expect(run.output).toContain(MANIFEST_FILE);
    expect(run.output).not.toMatch(/\s+at .*\.(ts|js)/);
    expect(snapshot(root)).toEqual(before);
  });

  it("reports a file it cannot write, naming it, with nothing half written", async () => {
    const root = await project();
    // A file where the features folder should be: the checks pass, then the write cannot make the folder.
    rmSync(join(root, "src/features"), { recursive: true, force: true });
    writeFileSync(join(root, "src/features"), "not a folder");
    const before = snapshot(root);

    const run = await createFeature(root, "orders");

    expect(run.exitCode).toBe(1);
    expect(run.output).not.toMatch(/\s+at .*\.(ts|js)/);
    expect(snapshot(root)).toEqual(before);
  });
});
