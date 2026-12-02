// Every file `init` writes, as one registry.
//
// A new generated file is a template plus an entry here: miss the entry and
// `init` never writes it, and `update` can never refresh it. Each entry names
// the packages its file needs, which is how `package.json` is built and how
// `doctor` knows what a project must depend on.
//
// Not here, on purpose: `package.json`, `openapi.json` and `.env` (written
// once by `init`, then the owner's), and what tools generate (the API client,
// `routeTree.gen.ts`).

import type { ChecklistOptionId, Framework, ProjectOptions } from "./options.ts";
import type { TemplateContext } from "./render.ts";

/** One file `init` writes, and how `update` treats it later. */
export interface CatalogEntry {
  /** The name `update <name>` and `--diff <name>` take. Unique. */
  readonly slug: string;
  /** Project-relative, forward slashes. */
  readonly path: string;
  /** Under `templates/`, `.eta` included. */
  readonly template: string;
  /** The group `update <group>` takes. */
  readonly group: string;
  /** Whether a project with [options] has this file. */
  readonly when: (options: ProjectOptions) => boolean;
  /** Packages the file needs, from package-versions.ts. */
  readonly packages: readonly string[];
  /**
   * Files `create feature` adds lines to: written by `init` and recorded, but
   * never refreshed by `update`, which would drop the features' lines.
   */
  readonly growsWithFeatures: boolean;
  /** Values this one template reads beside the project's (`it.skill`). */
  readonly extraContext: TemplateContext;
}

type When = (options: ProjectOptions) => boolean;

const always: When = () => true;

function onFrameworks(...frameworks: readonly Framework[]): When {
  return (options) => frameworks.includes(options.framework);
}

function withOption(option: ChecklistOptionId, also: When = always): When {
  return (options) => options.checklist.has(option) && also(options);
}

function withoutOption(option: ChecklistOptionId, also: When = always): When {
  return (options) => !options.checklist.has(option) && also(options);
}

const light = onFrameworks("vite");
const medium = onFrameworks("start");
const heavy = onFrameworks("next");
const tanstack = onFrameworks("vite", "start");
const webServer = onFrameworks("start", "next");

interface EntryOptions {
  readonly group: string;
  readonly when?: When;
  readonly packages?: readonly string[];
  readonly growsWithFeatures?: boolean;
  readonly extraContext?: TemplateContext;
}

function entry(slug: string, path: string, template: string, options: EntryOptions): CatalogEntry {
  return {
    slug,
    path,
    template,
    group: options.group,
    when: options.when ?? always,
    packages: options.packages ?? [],
    growsWithFeatures: options.growsWithFeatures ?? false,
    extraContext: options.extraContext ?? {},
  };
}

const LINT_PACKAGES = [
  "eslint",
  "@eslint/js",
  "typescript-eslint",
  "eslint-plugin-react-hooks",
  "eslint-config-prettier",
  "jiti",
];

const TEST_PACKAGES = [
  "vitest",
  "vite",
  "@vitejs/plugin-react",
  "jsdom",
  "@testing-library/react",
  "@testing-library/dom",
  "@testing-library/jest-dom",
  "@testing-library/user-event",
];

/** The shadcn/ui components moarch-web vendors; the upstream watch adds the same ones. */
export const SHADCN_COMPONENTS = [
  "alert",
  "badge",
  "button",
  "card",
  "input",
  "label",
  "skeleton",
  "table",
];

const PROJECT_FILES: readonly CatalogEntry[] = [
  entry("gitattributes", ".gitattributes", "common/gitattributes.eta", { group: "project" }),
  entry("editorconfig", ".editorconfig", "common/editorconfig.eta", { group: "project" }),
  entry("nvmrc", ".nvmrc", "common/nvmrc.eta", { group: "project" }),
  entry("gitignore", ".gitignore", "common/gitignore.eta", { group: "project" }),
  entry("env-example", ".env.example", "common/env.example.eta", { group: "project" }),
  entry("pnpm-workspace", "pnpm-workspace.yaml", "common/pnpm-workspace.yaml.eta", {
    group: "project",
  }),
  entry("tsconfig", "tsconfig.json", "common/tsconfig.json.eta", {
    group: "project",
    packages: ["typescript", "@types/node", "@types/react", "@types/react-dom"],
  }),
  entry("readme", "README.md", "common/README.md.eta", { group: "docs" }),
  entry("architecture-doc", "docs/ARCHITECTURE.md", "common/docs/ARCHITECTURE.md.eta", {
    group: "docs",
  }),
  entry("security-doc", "docs/SECURITY.md", "common/docs/SECURITY.md.eta", { group: "docs" }),
  entry("deploy-doc", "docs/DEPLOY.md", "common/docs/DEPLOY.md.eta", { group: "docs" }),
  entry("vscode-settings", ".vscode/settings.json", "common/vscode/settings.json.eta", {
    group: "editor",
  }),
  entry("vscode-extensions", ".vscode/extensions.json", "common/vscode/extensions.json.eta", {
    group: "editor",
  }),
];

const QUALITY_FILES: readonly CatalogEntry[] = [
  entry("prettierrc", ".prettierrc", "common/prettierrc.eta", {
    group: "quality",
    packages: ["prettier", "prettier-plugin-tailwindcss"],
  }),
  entry("prettierignore", ".prettierignore", "common/prettierignore.eta", { group: "quality" }),
  entry("eslint-config", "eslint.config.ts", "common/eslint.config.ts.eta", {
    group: "quality",
    when: tanstack,
    packages: LINT_PACKAGES,
  }),
  entry("eslint-config", "eslint.config.ts", "common/eslint.config.ts.eta", {
    group: "quality",
    when: heavy,
    packages: [...LINT_PACKAGES, "@next/eslint-plugin-next"],
  }),
  entry("vitest-config", "vitest.config.ts", "common/vitest.config.ts.eta", {
    group: "testing",
    packages: TEST_PACKAGES,
  }),
  entry("testing-setup", "src/testing/setup.ts", "common/src/testing/setup.ts.eta", {
    group: "testing",
  }),
  entry("testing-server", "src/testing/server.ts", "common/src/testing/server.ts.eta", {
    group: "testing",
    packages: ["msw"],
  }),
  entry("testing-render", "src/testing/render.tsx", "common/src/testing/render.tsx.eta", {
    group: "testing",
  }),
  entry(
    "testing-handlers",
    "src/testing/handlers/index.ts",
    "common/src/testing/handlers/index.ts.eta",
    {
      group: "testing",
      growsWithFeatures: true,
    },
  ),
  entry(
    "testing-health-handlers",
    "src/testing/handlers/health.ts",
    "common/src/testing/handlers/health.ts.eta",
    { group: "testing" },
  ),
];

const API_FILES: readonly CatalogEntry[] = [
  entry("openapi-ts-config", "openapi-ts.config.ts", "common/openapi-ts.config.ts.eta", {
    group: "api",
    packages: ["@hey-api/openapi-ts", "zod"],
  }),
  entry("pull-openapi", "scripts/pull-openapi.ts", "common/scripts/pull-openapi.ts.eta", {
    group: "api",
  }),
  entry(
    "check-api-client",
    "scripts/check-api-client.ts",
    "common/scripts/check-api-client.ts.eta",
    {
      group: "api",
    },
  ),
  entry("api-error", "src/lib/api/api-error.ts", "common/src/lib/api/api-error.ts.eta", {
    group: "api",
    packages: ["zod"],
  }),
  entry("api-transport", "src/lib/api/transport.ts", "common/src/lib/api/transport.ts.eta", {
    group: "api",
  }),
  entry("api-client", "src/lib/api/client.ts", "common/src/lib/api/client.ts.eta", {
    group: "api",
  }),
  entry("api-client-test", "src/lib/api/client.test.ts", "common/src/lib/api/client.test.ts.eta", {
    group: "api",
  }),
  entry(
    "hey-api-config",
    "src/lib/api/hey-api-config.ts",
    "common/src/lib/api/hey-api-config.ts.eta",
    {
      group: "api",
    },
  ),
  entry("query-client", "src/lib/query-client.ts", "common/src/lib/query-client.ts.eta", {
    group: "api",
    packages: ["@tanstack/react-query"],
  }),
];

const SHARED_SOURCE: readonly CatalogEntry[] = [
  entry("styles", "src/styles.css", "common/src/styles.css.eta", {
    group: "ui",
    packages: ["tailwindcss"],
  }),
  entry("cn", "src/lib/cn.ts", "common/src/lib/cn.ts.eta", {
    group: "ui",
    packages: ["clsx", "tailwind-merge"],
  }),
  entry(
    "use-online-status",
    "src/lib/use-online-status.ts",
    "common/src/lib/use-online-status.ts.eta",
    {
      group: "ui",
      packages: ["react", "react-dom"],
    },
  ),
  entry("public-config", "src/config/public-config.ts", "common/src/config/public-config.ts.eta", {
    group: "config",
    packages: ["zod"],
  }),
  entry("server-config", "src/config/server-config.ts", "common/src/config/server-config.ts.eta", {
    group: "config",
    when: webServer,
  }),
  entry(
    "server-config-test",
    "src/config/server-config.test.ts",
    "common/src/config/server-config.test.ts.eta",
    { group: "config", when: webServer },
  ),
  entry(
    "app-shell",
    "src/components/layout/app-shell.tsx",
    "common/src/components/layout/app-shell.tsx.eta",
    {
      group: "layout",
    },
  ),
  entry(
    "nav-links",
    "src/components/layout/nav-links.ts",
    "common/src/components/layout/nav-links.ts.eta",
    {
      group: "layout",
      growsWithFeatures: true,
    },
  ),
  entry(
    "chunk-reload",
    "src/components/errors/chunk-reload.ts",
    "common/src/components/errors/chunk-reload.ts.eta",
    {
      group: "errors",
    },
  ),
  entry(
    "chunk-reload-test",
    "src/components/errors/chunk-reload.test.ts",
    "common/src/components/errors/chunk-reload.test.ts.eta",
    { group: "errors" },
  ),
  entry(
    "error-page",
    "src/components/errors/error-page.tsx",
    "common/src/components/errors/error-page.tsx.eta",
    {
      group: "errors",
    },
  ),
  entry(
    "error-reference",
    "src/components/errors/error-reference.ts",
    "common/src/components/errors/error-reference.ts.eta",
    { group: "errors" },
  ),
  entry(
    "not-found-page",
    "src/components/errors/not-found-page.tsx",
    "common/src/components/errors/not-found-page.tsx.eta",
    { group: "errors" },
  ),
  entry(
    "route-error-page",
    "src/components/errors/route-error-page.tsx",
    "common/src/components/errors/route-error-page.tsx.eta",
    { group: "errors" },
  ),
  entry("local-time", "src/components/local-time.tsx", "common/src/components/local-time.tsx.eta", {
    group: "ui",
  }),
  entry(
    "local-time-test",
    "src/components/local-time.test.tsx",
    "common/src/components/local-time.test.tsx.eta",
    { group: "ui" },
  ),
  entry(
    "read-api-status",
    "src/features/api-status/api/read-api-status.ts",
    "common/src/features/api-status/api/read-api-status.ts.eta",
    { group: "api-status" },
  ),
  entry(
    "api-status-panel",
    "src/features/api-status/components/api-status-panel.tsx",
    "common/src/features/api-status/components/api-status-panel.tsx.eta",
    { group: "api-status" },
  ),
  entry(
    "api-status-panel-test",
    "src/features/api-status/components/api-status-panel.test.tsx",
    "common/src/features/api-status/components/api-status-panel.test.tsx.eta",
    { group: "api-status" },
  ),
  entry("forwarding", "src/server/forwarding.ts", "common/src/server/forwarding.ts.eta", {
    group: "server",
  }),
  entry(
    "forwarding-test",
    "src/server/forwarding.test.ts",
    "common/src/server/forwarding.test.ts.eta",
    {
      group: "server",
    },
  ),
  entry(
    "security-headers",
    "src/server/security-headers.ts",
    "common/src/server/security-headers.ts.eta",
    {
      group: "server",
    },
  ),
];

const UI_KIT: readonly CatalogEntry[] = SHADCN_COMPONENTS.flatMap((component) => [
  entry(`ui-${component}`, `src/components/ui/${component}.tsx`, `ui-plain/${component}.tsx.eta`, {
    group: "ui",
    when: withoutOption("shadcn"),
  }),
  entry(`ui-${component}`, `src/components/ui/${component}.tsx`, `ui-shadcn/${component}.tsx.eta`, {
    group: "ui",
    when: withOption("shadcn"),
    packages: ["radix-ui", "class-variance-authority"],
  }),
]);

const LIGHT_FILES: readonly CatalogEntry[] = [
  entry("index-html", "index.html", "vite/index.html.eta", { group: "app", when: light }),
  entry("vite-config", "vite.config.ts", "vite/vite.config.ts.eta", {
    group: "app",
    when: light,
    packages: [
      "vite",
      "@vitejs/plugin-react",
      "@tailwindcss/vite",
      "@tanstack/router-plugin",
      "@tanstack/router-cli",
    ],
  }),
  entry("dev-forwarding", "src/server/dev-forwarding.ts", "vite/src/server/dev-forwarding.ts.eta", {
    group: "server",
    when: light,
  }),
  entry("main", "src/main.tsx", "vite/src/main.tsx.eta", {
    group: "app",
    when: light,
    packages: ["react", "react-dom"],
  }),
  entry("router", "src/router.tsx", "vite/src/router.tsx.eta", {
    group: "app",
    when: light,
    packages: ["@tanstack/react-router"],
  }),
  entry("nginx-template", "nginx.conf.template", "vite/nginx.conf.template.eta", {
    group: "server",
    when: light,
  }),
  entry(
    "check-api-url",
    "docker-entrypoint.d/10-check-api-url.envsh",
    "vite/docker-entrypoint.d/10-check-api-url.envsh.eta",
    { group: "server", when: light },
  ),
];

const TANSTACK_ROUTES: readonly CatalogEntry[] = [
  entry("root-route", "src/routes/__root.tsx", "tanstack/src/routes/__root.tsx.eta", {
    group: "app",
    when: tanstack,
  }),
  entry("home-route", "src/routes/index.tsx", "tanstack/src/routes/index.tsx.eta", {
    group: "app",
    when: tanstack,
  }),
];

const MEDIUM_FILES: readonly CatalogEntry[] = [
  entry("vite-config", "vite.config.ts", "start/vite.config.ts.eta", {
    group: "app",
    when: medium,
    packages: [
      "vite",
      "@vitejs/plugin-react",
      "@tailwindcss/vite",
      "@tanstack/react-start",
      "@tanstack/router-cli",
    ],
  }),
  // `pnpm routes` (tsr) writes the same route tree as Start's build, footer
  // included, so the types it registers survive either one.
  entry("tsr-config", "tsr.config.json", "start/tsr.config.json.eta", {
    group: "app",
    when: medium,
  }),
  entry("router", "src/router.tsx", "start/src/router.tsx.eta", {
    group: "app",
    when: medium,
    packages: ["@tanstack/react-router", "@tanstack/react-start", "react", "react-dom"],
  }),
  entry("start-server", "server.ts", "start/server.ts.eta", {
    group: "server",
    when: medium,
    packages: ["srvx"],
  }),
  entry("start-entry", "src/start.ts", "start/src/start.ts.eta", { group: "app", when: medium }),
  entry("start-middleware", "src/server/middleware.ts", "start/src/server/middleware.ts.eta", {
    group: "server",
    when: medium,
  }),
  entry(
    "start-forward-route",
    "src/server/forward-route.ts",
    "start/src/server/forward-route.ts.eta",
    {
      group: "server",
      when: medium,
    },
  ),
  entry("start-api-route", "src/routes/api/$.ts", "start/src/routes/api/$.ts.eta", {
    group: "server",
    when: medium,
  }),
  entry("start-ready-route", "src/routes/health/ready.ts", "start/src/routes/health/ready.ts.eta", {
    group: "server",
    when: medium,
  }),
];

const WEB_SERVER_FILES: readonly CatalogEntry[] = [
  entry(
    "forward-to-api",
    "src/server/forward-to-api.ts",
    "common/src/server/forward-to-api.ts.eta",
    {
      group: "server",
      when: webServer,
    },
  ),
  entry(
    "forward-to-api-test",
    "src/server/forward-to-api.test.ts",
    "common/src/server/forward-to-api.test.ts.eta",
    { group: "server", when: webServer },
  ),
  entry(
    "request-guards",
    "src/server/request-guards.ts",
    "common/src/server/request-guards.ts.eta",
    {
      group: "server",
      when: webServer,
    },
  ),
  entry(
    "request-guards-test",
    "src/server/request-guards.test.ts",
    "common/src/server/request-guards.test.ts.eta",
    { group: "server", when: webServer },
  ),
  entry("server-api", "src/server/server-api.ts", "common/src/server/server-api.ts.eta", {
    group: "server",
    when: webServer,
  }),
];

const HEAVY_FILES: readonly CatalogEntry[] = [
  entry("next-config", "next.config.ts", "next/next.config.ts.eta", {
    group: "app",
    when: heavy,
    packages: ["next", "react", "react-dom"],
  }),
  entry("postcss-config", "postcss.config.mjs", "next/postcss.config.mjs.eta", {
    group: "app",
    when: heavy,
    packages: ["@tailwindcss/postcss"],
  }),
  entry("next-layout", "src/app/layout.tsx", "next/src/app/layout.tsx.eta", {
    group: "app",
    when: heavy,
  }),
  entry("next-providers", "src/app/providers.tsx", "next/src/app/providers.tsx.eta", {
    group: "app",
    when: heavy,
  }),
  entry("next-home", "src/app/page.tsx", "next/src/app/page.tsx.eta", {
    group: "app",
    when: heavy,
  }),
  entry("next-not-found", "src/app/not-found.tsx", "next/src/app/not-found.tsx.eta", {
    group: "errors",
    when: heavy,
  }),
  entry("next-error", "src/app/error.tsx", "next/src/app/error.tsx.eta", {
    group: "errors",
    when: heavy,
  }),
  entry("next-global-error", "src/app/global-error.tsx", "next/src/app/global-error.tsx.eta", {
    group: "errors",
    when: heavy,
  }),
  entry("next-server", "server.ts", "next/server.ts.eta", { group: "server", when: heavy }),
  entry("next-instrumentation", "src/instrumentation.ts", "next/src/instrumentation.ts.eta", {
    group: "server",
    when: heavy,
  }),
  entry("next-proxy", "src/proxy.ts", "next/src/proxy.ts.eta", { group: "server", when: heavy }),
  entry(
    "next-forward-route",
    "src/server/forward-route.ts",
    "next/src/server/forward-route.ts.eta",
    {
      group: "server",
      when: heavy,
      packages: ["server-only"],
    },
  ),
  entry("next-api-route", "src/app/api/[...path]/route.ts", "next/src/app/api/route.ts.eta", {
    group: "server",
    when: heavy,
  }),
  entry(
    "next-ready-route",
    "src/app/health/ready/route.ts",
    "next/src/app/health/ready/route.ts.eta",
    {
      group: "server",
      when: heavy,
      packages: ["server-only"],
    },
  ),
];

const OPTION_FILES: readonly CatalogEntry[] = [
  entry("ci-workflow", ".github/workflows/ci.yml", "ci/ci.yml.eta", {
    group: "ci",
    when: withOption("ci"),
  }),
  entry("dockerfile", "Dockerfile", "docker/Dockerfile.eta", {
    group: "docker",
    when: withOption("docker"),
  }),
  entry("dockerignore", ".dockerignore", "docker/dockerignore.eta", {
    group: "docker",
    when: withOption("docker"),
  }),
  entry("lefthook", "lefthook.yml", "ci/lefthook.yml.eta", {
    group: "git-hooks",
    when: withOption("git-hooks"),
    packages: ["lefthook"],
  }),
  entry("playwright-config", "playwright.config.ts", "e2e/playwright.config.ts.eta", {
    group: "e2e",
    when: withOption("e2e"),
    packages: ["@playwright/test"],
  }),
  entry("e2e-app", "e2e/app.spec.ts", "e2e/app.spec.ts.eta", {
    group: "e2e",
    when: withOption("e2e"),
  }),
  entry("components-json", "components.json", "ui-shadcn/components.json.eta", {
    group: "ui",
    when: withOption("shadcn"),
  }),
];

/** A skill the AI guide writes for the project's agents. */
interface ProjectSkill {
  readonly name: string;
  readonly description: string;
}

/** The agent skills the AI guide writes, each also pointed at from `.claude/skills/`. */
export const PROJECT_SKILLS: readonly ProjectSkill[] = [
  {
    name: "add-feature",
    description:
      "Add a business area: run moarch-web create feature, then build its pages and hooks from the API description. Use when asked for a new feature, page or area of the app.",
  },
  {
    name: "fix-bug",
    description:
      "Fix a bug by reproducing it with a failing test first, then fixing the cause. Use when something is broken or behaves unexpectedly.",
  },
  {
    name: "write-tests",
    description:
      "Write Vitest and Testing Library tests that prove behaviour, with the API mocked by MSW. Use when adding or improving tests.",
  },
  {
    name: "make-readable",
    description:
      "Make code easier to read without changing what it does: names, small functions, comments that explain why. Use when asked to clean up or clarify code.",
  },
  {
    name: "explain",
    description:
      "Explain how this app works, step by step through the real files, with links to the docs. Use when asked how something works or why it is written that way.",
  },
];

const AI_FILES: readonly CatalogEntry[] = [
  entry("agents-md", "AGENTS.md", "ai/AGENTS.md.eta", { group: "ai", when: withOption("ai") }),
  entry("claude-md", "CLAUDE.md", "ai/CLAUDE.md.eta", { group: "ai", when: withOption("ai") }),
  entry("claude-settings", ".claude/settings.json", "ai/claude-settings.json.eta", {
    group: "ai",
    when: withOption("ai"),
  }),
  entry("format-hook", ".claude/hooks/format-edited-file.mjs", "ai/format-edited-file.mjs.eta", {
    group: "ai",
    when: withOption("ai"),
  }),
  entry("gemini-settings", ".gemini/settings.json", "ai/gemini-settings.json.eta", {
    group: "ai",
    when: withOption("ai"),
  }),
  ...PROJECT_SKILLS.flatMap((skill) => [
    entry(
      `skill-${skill.name}`,
      `.agents/skills/${skill.name}/SKILL.md`,
      `ai/skills/${skill.name}.md.eta`,
      {
        group: "ai",
        when: withOption("ai"),
        extraContext: { skill },
      },
    ),
    entry(
      `claude-skill-${skill.name}`,
      `.claude/skills/${skill.name}/SKILL.md`,
      "ai/claude-skill.md.eta",
      { group: "ai", when: withOption("ai"), extraContext: { skill } },
    ),
  ]),
];

/** Every file `init` can write, across every framework and option. */
export const CATALOG: readonly CatalogEntry[] = [
  ...PROJECT_FILES,
  ...QUALITY_FILES,
  ...API_FILES,
  ...SHARED_SOURCE,
  ...UI_KIT,
  ...LIGHT_FILES,
  ...TANSTACK_ROUTES,
  ...MEDIUM_FILES,
  ...WEB_SERVER_FILES,
  ...HEAVY_FILES,
  ...OPTION_FILES,
  ...AI_FILES,
];

/** The catalog entries a project with [options] has, in catalog order. */
export function entriesFor(options: ProjectOptions): CatalogEntry[] {
  return CATALOG.filter((candidate) => candidate.when(options));
}
