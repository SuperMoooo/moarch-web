// Reading the project's files when they may be missing.

import { existsSync, readFileSync, statSync } from "node:fs";

/** Raised when a folder (or anything but a file) sits where moarch-web expects a file. */
export class NotAFileError extends Error {
  readonly path: string;

  constructor(path: string) {
    super(
      `${path} is a folder where moarch-web expects a file. Move it, then run the command again.`,
    );
    this.path = path;
  }
}

/**
 * The text of the file at [path], or undefined when nothing is there. A
 * folder in its place is `NotAFileError`, not a raw `EISDIR` from deep in a
 * command: the owner has to move it, and the command has written nothing yet.
 */
export function readIfExists(path: string): string | undefined {
  if (!existsSync(path)) {
    return undefined;
  }
  if (!statSync(path).isFile()) {
    throw new NotAFileError(path);
  }
  return readFileSync(path, "utf8");
}
