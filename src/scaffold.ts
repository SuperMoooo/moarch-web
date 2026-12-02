// What a project's files are, worked out in memory. Pure: nothing here reads
// the disk or runs a process, which is what makes `--dry-run` exact and lets
// the tests render every framework and option combination in seconds.

import { entriesFor, type CatalogEntry } from "./catalog.ts";
import { FilePlan } from "./file-plan.ts";
import { hasOption, type ProjectOptions } from "./options.ts";
import {
  NODE_MAJOR,
  PNPM_VERSION,
  PRETTIER_TAILWIND_PLUGIN_VERSION,
  PRETTIER_VERSION,
  packageVersion,
} from "./package-versions.ts";
import { renderTemplate, type TemplateContext } from "./render.ts";
import { MOARCH_WEB_VERSION } from "./version.ts";

/** One catalog file, rendered. */
export interface RenderedFile {
  readonly slug: string;
  readonly path: string;
  readonly group: string;
  readonly content: string;
  readonly growsWithFeatures: boolean;
}

/** Everything `init` writes, and the packages it installs. */
export interface ProjectPlan {
  readonly plan: FilePlan;
  /** The catalog files alone: what the manifest records. */
  readonly catalogFiles: readonly RenderedFile[];
  readonly dependencies: Readonly<Record<string, string>>;
  readonly devDependencies: Readonly<Record<string, string>>;
}

/** The values every template can read as `it.<name>`. */
export function templateContext(options: ProjectOptions): TemplateContext {
  return {
    name: options.name,
    framework: options.framework,
    isLight: options.framework === "vite",
    isMedium: options.framework === "start",
    isHeavy: options.framework === "next",
    isTanStack: options.framework !== "next",
    hasWebServer: options.framework !== "vite",
    has: {
      ci: hasOption(options, "ci"),
      docker: hasOption(options, "docker"),
      gitHooks: hasOption(options, "git-hooks"),
      ai: hasOption(options, "ai"),
      e2e: hasOption(options, "e2e"),
      shadcn: hasOption(options, "shadcn"),
    },
    versions: {
      node: NODE_MAJOR,
      pnpm: PNPM_VERSION,
      prettier: PRETTIER_VERSION,
      prettierTailwindPlugin: PRETTIER_TAILWIND_PLUGIN_VERSION,
      moarchWeb: MOARCH_WEB_VERSION,
    },
  };
}

function renderEntry(catalogEntry: CatalogEntry, context: TemplateContext): RenderedFile {
  return {
    slug: catalogEntry.slug,
    path: catalogEntry.path,
    group: catalogEntry.group,
    content: renderTemplate(catalogEntry.template, { ...context, ...catalogEntry.extraContext }),
    growsWithFeatures: catalogEntry.growsWithFeatures,
  };
}

/** Every catalog file a project with [options] has, rendered from the current templates. */
export function renderCatalog(options: ProjectOptions): RenderedFile[] {
  const context = templateContext(options);
  return entriesFor(options).map((catalogEntry) => renderEntry(catalogEntry, context));
}

/** The packages a project with [options] needs, split as `package.json` lists them. */
export function packagesFor(options: ProjectOptions): {
  dependencies: Record<string, string>;
  devDependencies: Record<string, string>;
} {
  const names = new Set(entriesFor(options).flatMap((catalogEntry) => catalogEntry.packages));
  const dependencies: Record<string, string> = {};
  const devDependencies: Record<string, string> = {};
  for (const name of [...names].sort()) {
    const version = packageVersion(name);
    const target = version.kind === "dependency" ? dependencies : devDependencies;
    target[name] = version.range;
  }
  return { dependencies, devDependencies };
}

function scriptsFor(options: ProjectOptions): Record<string, string> {
  const usesRouteGenerator = options.framework !== "next";
  const frameworkScripts: Record<ProjectOptions["framework"], Record<string, string>> = {
    vite: { dev: "vite", build: "vite build", start: "vite preview" },
    start: {
      dev: "vite dev",
      build: "vite build",
      start: "node --env-file-if-exists=.env server.ts",
    },
    // server.ts serves the build; .env is read only when it exists, so a
    // container passes its configuration as real environment variables.
    next: {
      dev: "next dev",
      build: "next build",
      start: "node --env-file-if-exists=.env server.ts",
    },
  };
  const checkSteps = [
    ...(usesRouteGenerator ? ["pnpm routes"] : []),
    "pnpm typecheck",
    "pnpm lint",
    "pnpm format:check",
    "pnpm test",
  ];
  return {
    ...frameworkScripts[options.framework],
    ...(usesRouteGenerator ? { routes: "tsr generate" } : {}),
    test: "vitest run",
    typecheck: options.framework === "next" ? "next typegen && tsc --noEmit" : "tsc --noEmit",
    lint: "eslint . --max-warnings 0",
    format: "prettier --write .",
    "format:check": "prettier --check .",
    check: checkSteps.join(" && "),
    "api:pull": "node scripts/pull-openapi.ts",
    "api:generate": "openapi-ts",
    "api:check": "node scripts/check-api-client.ts",
    ...(hasOption(options, "e2e") ? { e2e: "playwright test" } : {}),
  };
}

/** The project's `package.json`, written once by `init` and the owner's afterwards. */
export function renderPackageJson(options: ProjectOptions): string {
  const { dependencies, devDependencies } = packagesFor(options);
  const packageJson = {
    name: options.name,
    version: "0.1.0",
    private: true,
    type: "module",
    packageManager: `pnpm@${PNPM_VERSION}`,
    engines: { node: `>=${NODE_MAJOR}` },
    scripts: scriptsFor(options),
    dependencies,
    devDependencies,
  };
  return `${JSON.stringify(packageJson, null, 2)}\n`;
}

/** Every file `init` writes for [options], plus the packages it installs. */
export function planProject(options: ProjectOptions): ProjectPlan {
  const catalogFiles = renderCatalog(options);
  const plan = new FilePlan();
  plan.add("package.json", renderPackageJson(options));
  // moarch-py's health checks, so the client generates and the home page
  // works before any API exists; `pnpm api:pull` replaces it.
  plan.add("openapi.json", renderTemplate("common/openapi.json.eta", templateContext(options)));
  for (const file of catalogFiles) {
    plan.add(file.path, file.content);
  }
  return { plan, catalogFiles, ...packagesFor(options) };
}
