// Runs pnpm, git, lefthook and Prettier as child processes.
//
// Always through cross-spawn, with the arguments as an array and never a
// command string. On Windows `pnpm` is `pnpm.cmd`, which Node can only start
// through `cmd.exe`; cross-spawn escapes every argument for it, so a project
// folder named `my app & co` is a folder name, not a second command.

import { statSync } from "node:fs";
import { delimiter, isAbsolute, join } from "node:path";

import { spawn } from "cross-spawn";

/** What a finished process left behind. */
export interface ProcessResult {
  readonly exitCode: number;
  /** Its stdout and stderr, interleaved in the order they arrived. */
  readonly output: string;
  /** True when the command is not installed, so it never started. */
  readonly missing: boolean;
}

/** Where and how to run a process. */
export interface RunOptions {
  readonly cwd: string;
  readonly env?: Readonly<Record<string, string>>;
}

/** Starts processes; the real one spawns them, tests record them instead. */
export interface ProcessRunner {
  run(command: string, args: readonly string[], options: RunOptions): Promise<ProcessResult>;
}

function isMissingCommand(error: unknown): boolean {
  return error instanceof Error && "code" in error && error.code === "ENOENT";
}

const WINDOWS_DEFAULT_EXTENSIONS = ".COM;.EXE;.BAT;.CMD";

function isFile(path: string): boolean {
  try {
    return statSync(path).isFile();
  } catch {
    return false;
  }
}

/** The value of PATH in [env]; Windows spells the name `Path` and ignores case. */
function pathVariable(env: Readonly<Record<string, string | undefined>>): string {
  const name = Object.keys(env).find((key) => key.toUpperCase() === "PATH");
  return name === undefined ? "" : (env[name] ?? "");
}

/**
 * The absolute path of [command] found in the folders PATH lists, or undefined.
 *
 * cross-spawn would search the working folder first on Windows, so a `git.cmd`
 * in a cloned repository would run in place of git. Here only absolute PATH
 * entries count: an empty or relative one means "the current folder" and is
 * skipped. An absolute [command] is used as given; a relative path such as
 * `./git` is never looked up, so it counts as missing.
 */
export function findOnPath(
  command: string,
  env: Readonly<Record<string, string | undefined>>,
  platform: NodeJS.Platform = process.platform,
): string | undefined {
  if (isAbsolute(command)) {
    return isFile(command) ? command : undefined;
  }
  if (command.includes("/") || command.includes("\\")) {
    return undefined;
  }
  const isWindows = platform === "win32";
  const suffixes = isWindows
    ? (env["PATHEXT"] ?? WINDOWS_DEFAULT_EXTENSIONS).split(";").filter((suffix) => suffix !== "")
    : [""];
  for (const folder of pathVariable(env).split(delimiter)) {
    if (!isAbsolute(folder)) {
      continue;
    }
    for (const suffix of suffixes) {
      const candidate = join(folder, command + suffix);
      if (isFile(candidate)) {
        return candidate;
      }
    }
  }
  return undefined;
}

const NO_CURRENT_FOLDER_LOOKUP = "NoDefaultCurrentDirectoryInExePath";

/**
 * The environment a child process gets: this process's, [overrides], and on
 * Windows `NoDefaultCurrentDirectoryInExePath`. `findOnPath` keeps the
 * project folder out of the command moarch-web starts, but that command may
 * be a batch file: npm's `pnpm.cmd` shim starts `node` by its bare name,
 * and cmd.exe looks for a bare name in the current folder (the project)
 * before PATH. With the variable set, cmd.exe skips the current folder, so a
 * `node.cmd` committed to a cloned repository never runs.
 */
export function childEnvironment(
  overrides: Readonly<Record<string, string>> | undefined,
  platform: NodeJS.Platform = process.platform,
): Record<string, string | undefined> {
  const env = { ...process.env, ...overrides };
  if (platform === "win32") {
    // Windows names are case-blind: drop any other spelling the parent has, so
    // the child never gets two entries for one variable.
    for (const name of Object.keys(env)) {
      if (name.toUpperCase() === NO_CURRENT_FOLDER_LOOKUP.toUpperCase()) {
        Reflect.deleteProperty(env, name);
      }
    }
    env[NO_CURRENT_FOLDER_LOOKUP] = "1";
  }
  return env;
}

/** Runs real processes and collects their output. */
export const spawnRunner: ProcessRunner = {
  run(command: string, args: readonly string[], options: RunOptions): Promise<ProcessResult> {
    return new Promise((resolve) => {
      const env = childEnvironment(options.env);
      const executable = findOnPath(command, env);
      if (executable === undefined) {
        resolve({ exitCode: 127, output: `${command}: command not found`, missing: true });
        return;
      }
      const child = spawn(executable, [...args], {
        cwd: options.cwd,
        env,
        stdio: ["ignore", "pipe", "pipe"],
      });
      const chunks: Buffer[] = [];
      child.stdout.on("data", (chunk: Buffer) => chunks.push(chunk));
      child.stderr.on("data", (chunk: Buffer) => chunks.push(chunk));
      child.on("error", (error: Error) => {
        resolve({ exitCode: 127, output: error.message, missing: isMissingCommand(error) });
      });
      child.on("close", (code: number | null) => {
        // Never "missing" once it ran: `findOnPath` already found the
        // executable, so a "not recognized" line in its output comes from a
        // command the script itself called, and is that script's failure.
        resolve({
          exitCode: code ?? 1,
          output: Buffer.concat(chunks).toString("utf8"),
          missing: false,
        });
      });
    });
  },
};
