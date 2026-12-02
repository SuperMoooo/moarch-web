// The command line: parses arguments with commander and hands each command to
// `src/commands/`. Nothing here touches the disk or runs a process itself.
import { Command, CommanderError } from "commander";

import { runCreateFeature } from "./commands/create-feature.ts";
import { runDoctor } from "./commands/doctor.ts";
import { runInit } from "./commands/init.ts";
import { runUpdate } from "./commands/update.ts";
import { NotAFileError } from "./disk.ts";
import { RecordedOutput, type Output } from "./output.ts";
import type { ProcessRunner } from "./processes.ts";
import type { Terminal } from "./terminal.ts";
import { MOARCH_WEB_VERSION } from "./version.ts";

/** What the commands reach outside the process; tests pass stand-ins. */
export interface CliEnvironment {
  readonly cwd: string;
  readonly output: Output;
  readonly runner: ProcessRunner;
  readonly terminal: Terminal;
}

/** What one run of the CLI ended with: its exit code and everything it printed. */
export interface CliResult {
  exitCode: number;
  output: string;
}

/** The options commander parses for `init`. */
interface InitFlags {
  readonly framework?: string;
  readonly all?: boolean;
  readonly dryRun?: boolean;
  readonly install: boolean;
}

/** The options commander parses for `doctor`. */
interface DoctorFlags {
  readonly fix?: boolean;
}

/** The options commander parses for `update`. */
interface UpdateFlags {
  readonly list?: boolean;
  readonly diff?: boolean;
  readonly dryRun?: boolean;
  readonly force?: boolean;
}

/** The options commander parses for `create feature`. */
interface CreateFeatureFlags {
  readonly project?: string;
  readonly dryRun?: boolean;
}

/**
 * Builds the `moarch-web` program. Each command's action stores its exit code
 * through [setExitCode], since commander's actions return nothing.
 */
export function buildProgram(
  environment: CliEnvironment,
  setExitCode: (code: number) => void,
): Command {
  const { output } = environment;
  const program = new Command("moarch-web")
    .description("Scaffold and grow React web apps on Tailwind and TypeScript.")
    .version(MOARCH_WEB_VERSION, "-v, --version")
    .configureOutput({
      writeOut: (text) => {
        output.line(text.trimEnd());
      },
      writeErr: (text) => {
        output.problem(text.trimEnd());
      },
    })
    .exitOverride();

  program
    .command("init")
    .description("Create a new project, in ./<name> or the current folder.")
    .argument("[name]", "the project's name and folder (default: the current folder)")
    .option("--framework <framework>", "vite (light), start (medium) or next (heavy)")
    .option("--all", "take every default without asking")
    .option("--dry-run", "print every file and package, and write nothing")
    .option("--no-install", "write the files and stop before installing")
    .action(async (name: string | undefined, flags: InitFlags) => {
      setExitCode(
        await runInit(
          {
            name,
            framework: flags.framework,
            all: flags.all === true,
            dryRun: flags.dryRun === true,
            install: flags.install,
          },
          environment,
        ),
      );
    });
  program
    .command("create")
    .description("Add to a project: `create feature <name>`.")
    .command("feature")
    .description("Add a feature: its page, route, API hooks, mock API and nav link.")
    .argument("<name>", "the feature's name, matched to the API's tags")
    .option("-p, --project <folder>", "the project's folder (default: the current folder)")
    .option("--dry-run", "print what would be written, and write nothing")
    .action(async (name: string, flags: CreateFeatureFlags) => {
      setExitCode(
        await runCreateFeature(
          { name, project: flags.project, dryRun: flags.dryRun === true },
          environment,
        ),
      );
    });
  program
    .command("update")
    .description("Refresh generated files you have not edited, from this version's templates.")
    .argument("[names...]", "names or groups to act on (default: every file)")
    .option("--list", "print every name and group")
    .option("--diff", "print what a refresh would change")
    .option("--dry-run", "print what would be written, and write nothing")
    .option("--force", "also overwrite edited files (only the names given, when any are)")
    .action(async (names: string[], flags: UpdateFlags) => {
      setExitCode(
        await runUpdate(
          {
            names,
            list: flags.list === true,
            diff: flags.diff === true,
            dryRun: flags.dryRun === true,
            force: flags.force === true,
          },
          environment,
        ),
      );
    });
  program
    .command("doctor")
    .description("Check a project, and repair it with --fix.")
    .option("--fix", "repair what needs no decision, then check again")
    .action(async (flags: DoctorFlags) => {
      setExitCode(await runDoctor({ fix: flags.fix === true }, environment));
    });

  return program;
}

/** Runs the CLI with [args] (no node or script path) and returns its exit code. */
export async function runProgram(
  args: readonly string[],
  environment: CliEnvironment,
): Promise<number> {
  let exitCode = 0;
  const program = buildProgram(environment, (code) => {
    exitCode = code;
  });
  try {
    await program.parseAsync([...args], { from: "user" });
    return exitCode;
  } catch (error) {
    if (error instanceof CommanderError) {
      // `--help` and `--version` end through exitOverride with exit code 0.
      return error.exitCode;
    }
    if (error instanceof NotAFileError) {
      // Raised while a command reads, before it writes anything.
      environment.output.problem(error.message);
      return 1;
    }
    throw error;
  }
}

/** Runs the CLI with [args] in [environment], recording what it printed. */
export async function runCli(
  args: readonly string[],
  environment: Omit<CliEnvironment, "output">,
): Promise<CliResult> {
  const output = new RecordedOutput();
  const exitCode = await runProgram(args, { ...environment, output });
  return { exitCode, output: output.text };
}
