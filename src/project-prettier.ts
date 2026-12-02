// Formats text with the project's own Prettier and its own configuration, so
// what `update` compares and writes is exactly what `pnpm format` would leave.
// moarch-web never formats with a Prettier of its own: the project's pinned
// version is the one its format check runs.
import { createRequire } from "node:module";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

import type * as Prettier from "prettier";

/** Formats one project file's text as the project's `pnpm format` would. */
export interface Formatter {
  format(relativePath: string, content: string): Promise<string>;
}

/** Raised when the project has no Prettier installed to format with. */
export class ProjectPrettierMissingError extends Error {
  override readonly name = "ProjectPrettierMissingError";
}

function isPrettier(value: unknown): value is typeof Prettier {
  return (
    typeof value === "object" &&
    value !== null &&
    "format" in value &&
    "resolveConfig" in value &&
    "getFileInfo" in value
  );
}

/** The Prettier installed in the project at [root]. */
export async function loadProjectPrettier(root: string): Promise<Formatter> {
  let entry: string;
  try {
    entry = createRequire(join(root, "package.json")).resolve("prettier");
  } catch {
    throw new ProjectPrettierMissingError(
      "The project has no Prettier installed. Run `pnpm install` in it first.",
    );
  }
  const loaded: unknown = await import(pathToFileURL(entry).href);
  // `require` resolves Prettier's CommonJS entry, whose functions Node puts on
  // `default` when it is imported (a bundler may expose them directly).
  const prettier: unknown =
    typeof loaded === "object" && loaded !== null && !isPrettier(loaded) && "default" in loaded
      ? loaded.default
      : loaded;
  if (!isPrettier(prettier)) {
    throw new ProjectPrettierMissingError("The project's Prettier could not be loaded.");
  }
  const ignorePath = join(root, ".prettierignore");
  return {
    async format(relativePath: string, content: string): Promise<string> {
      const filepath = join(root, relativePath);
      const info = await prettier.getFileInfo(filepath, { ignorePath, resolveConfig: true });
      // A file Prettier skips (ignored, or a type it cannot parse) stays as rendered.
      if (info.ignored || info.inferredParser === null) {
        return content;
      }
      const options = (await prettier.resolveConfig(filepath)) ?? {};
      return prettier.format(content, { ...options, filepath });
    },
  };
}
