// The reviewed version of every package a generated project depends on.
//
// A range is `^<the version reviewed>`: new minors and patches arrive with
// `pnpm update`, a new major waits for a review here. A few are pinned exactly,
// each for the reason beside it. `init` writes these ranges into
// `package.json`; `doctor --fix` adds a missing package at its range.

/** Whether a package is needed at run time or only to build, test and lint. */
export type PackageKind = "dependency" | "devDependency";

/** One package a generated project may depend on. */
export interface PackageVersion {
  readonly range: string;
  readonly kind: PackageKind;
}

/**
 * Prettier and its Tailwind plugin are exact: a new release can format a file
 * differently, which would make every untouched generated file look edited to
 * `update` (the manifest's hashes are taken after formatting).
 */
export const PRETTIER_VERSION = "3.10.1";
export const PRETTIER_TAILWIND_PLUGIN_VERSION = "0.8.1";

/** pnpm, exact in `packageManager` so Corepack runs the same pnpm everywhere. */
export const PNPM_VERSION = "11.29.0";

/** Node's major, in `.nvmrc`, `engines.node` and the Docker images. */
export const NODE_MAJOR = 24;

/**
 * typescript-eslint supports TypeScript only below 6.1, so TypeScript stays
 * on the 6.0 line until typescript-eslint supports 7.
 */
const TYPESCRIPT_RANGE = "~6.0.3";

function dependency(range: string): PackageVersion {
  return { range, kind: "dependency" };
}

function devDependency(range: string): PackageVersion {
  return { range, kind: "devDependency" };
}

/** Every package a template may need, by name. Reviewed 2026-11-30. */
export const PACKAGE_VERSIONS: Readonly<Record<string, PackageVersion>> = {
  // Every framework
  react: dependency("^19.3.1"),
  "react-dom": dependency("^19.3.1"),
  "@tanstack/react-query": dependency("^5.108.4"),
  zod: dependency("^4.6.7"),
  clsx: dependency("^2.1.1"),
  "tailwind-merge": dependency("^3.7.1"),
  typescript: devDependency(TYPESCRIPT_RANGE),
  "@types/react": devDependency("^19.3.3"),
  "@types/react-dom": devDependency("^19.3.0"),
  "@types/node": devDependency(`^${NODE_MAJOR}.0.0`),
  tailwindcss: devDependency("^4.3.5"),
  prettier: devDependency(PRETTIER_VERSION),
  "prettier-plugin-tailwindcss": devDependency(PRETTIER_TAILWIND_PLUGIN_VERSION),
  eslint: devDependency("^10.16.0"),
  "@eslint/js": devDependency("^10.0.1"),
  "typescript-eslint": devDependency("^8.74.0"),
  "eslint-plugin-react-hooks": devDependency("^7.1.1"),
  "eslint-config-prettier": devDependency("^10.1.9"),
  jiti: devDependency("^2.7.0"),
  vite: devDependency("^8.4.0"),
  "@vitejs/plugin-react": devDependency("^6.3.0"),
  vitest: devDependency("^5.1.2"),
  jsdom: devDependency("^31.0.1"),
  "@testing-library/react": devDependency("^16.3.3"),
  "@testing-library/dom": devDependency("^10.4.2"),
  "@testing-library/jest-dom": devDependency("^8.0.0"),
  "@testing-library/user-event": devDependency("^14.6.13"),
  msw: devDependency("^3.0.8"),
  "@hey-api/openapi-ts": devDependency("^0.99.0"),

  // Light and medium
  "@tanstack/react-router": dependency("^1.170.46"),
  "@tanstack/router-plugin": devDependency("^1.170.0"),
  "@tanstack/router-cli": devDependency("^1.168.1"),
  "@tailwindcss/vite": devDependency("^4.3.5"),

  // Medium
  "@tanstack/react-start": dependency("^1.170.0"),
  // Serves medium's production build (server.ts); Start already depends on it.
  srvx: dependency("^1.0.8"),

  // Heavy
  next: dependency("^16.4.6"),
  "server-only": dependency("^0.0.1"),
  "@tailwindcss/postcss": devDependency("^4.3.5"),
  "@next/eslint-plugin-next": devDependency("^16.4.6"),

  // shadcn/ui
  "radix-ui": dependency("^1.8.1"),
  "class-variance-authority": dependency("^0.7.1"),

  // Checklist options
  "@playwright/test": devDependency("^1.65.1"),
  lefthook: devDependency("^2.2.4"),
};

/** The reviewed version of [name]; throws for a package this table does not list. */
export function packageVersion(name: string): PackageVersion {
  const version = PACKAGE_VERSIONS[name];
  if (version === undefined) {
    throw new Error(`${name} is not in package-versions.ts; review it and add it there.`);
  }
  return version;
}

/** Every package name a project can depend on, for the project-name rule. */
export function dependencyNames(): ReadonlySet<string> {
  return new Set(Object.keys(PACKAGE_VERSIONS));
}
