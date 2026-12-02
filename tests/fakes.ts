// Stand-ins for what the commands reach outside the process: child processes
// and the interactive terminal.
import type { ProcessResult, ProcessRunner, RunOptions } from "../src/processes.ts";
import type { Terminal } from "../src/terminal.ts";
import type { ChecklistOptionId, Framework } from "../src/options.ts";

/** One process a command started. */
export interface StartedProcess {
  readonly command: string;
  readonly args: readonly string[];
  readonly cwd: string;
}

/** How the fake answers one process: by default, success with no output. */
export type ProcessScript = (
  command: string,
  args: readonly string[],
) => Partial<ProcessResult> | undefined;

/** A process runner that starts nothing and records what it was asked to start. */
export class RecordingRunner implements ProcessRunner {
  readonly started: StartedProcess[] = [];
  private readonly script: ProcessScript;

  constructor(script: ProcessScript = () => undefined) {
    this.script = script;
  }

  run(command: string, args: readonly string[], options: RunOptions): Promise<ProcessResult> {
    this.started.push({ command, args, cwd: options.cwd });
    const answer = this.script(command, args) ?? {};
    return Promise.resolve({ exitCode: 0, output: "", missing: false, ...answer });
  }

  /** Each started process as one line, `pnpm install`. */
  get commandLines(): string[] {
    return this.started.map((started) => [started.command, ...started.args].join(" "));
  }
}

/** git answering that the folder is in no repository, and everything else succeeding. */
export const outsideAnyRepository: ProcessScript = (command, args) =>
  command === "git" && args[0] === "rev-parse"
    ? { exitCode: 128, output: "fatal: not a git repository" }
    : undefined;

/** A terminal with no one at it: commands take their defaults or stop. */
export const noTerminal: Terminal = {
  isInteractive: false,
  chooseFramework: () => Promise.resolve(undefined),
  chooseOptions: () => Promise.resolve(undefined),
};

/** A terminal whose person picks [framework] and [options]. */
export function answeringTerminal(
  framework: Framework,
  options: ReadonlySet<ChecklistOptionId>,
): Terminal {
  return {
    isInteractive: true,
    chooseFramework: () => Promise.resolve(framework),
    chooseOptions: () => Promise.resolve(options),
  };
}
