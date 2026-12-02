#!/usr/bin/env node
// The `moarch-web` executable: runs the CLI against the real terminal.
import { runProgram } from "./cli.ts";
import { processOutput } from "./output.ts";
import { spawnRunner } from "./processes.ts";
import { promptTerminal } from "./terminal.ts";

process.exitCode = await runProgram(process.argv.slice(2), {
  cwd: process.cwd(),
  output: processOutput,
  runner: spawnRunner,
  terminal: promptTerminal,
});
