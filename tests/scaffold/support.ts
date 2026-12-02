// What the scaffold suite shares: real projects made by the real CLI, real
// processes, a stub API to forward to, and the production server to probe.
import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, realpathSync } from "node:fs";
import { createServer, type IncomingHttpHeaders, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { stripVTControlCharacters } from "node:util";

import { spawn as crossSpawn } from "cross-spawn";

import { parseFramework, type Framework } from "../../src/options.ts";
import type { ProcessResult, ProcessRunner } from "../../src/processes.ts";

/** The framework this run covers: CI runs one per job. */
export const FRAMEWORK: Framework = frameworkToCover(
  process.env["MOARCH_WEB_SCAFFOLD_FRAMEWORK"] ?? "vite",
);

function frameworkToCover(requested: string): Framework {
  const framework = parseFramework(requested);
  if (framework === undefined) {
    throw new Error(
      `MOARCH_WEB_SCAFFOLD_FRAMEWORK must be vite, start or next, not "${requested}".`,
    );
  }
  return framework;
}

export const HAS_WEB_SERVER = FRAMEWORK !== "vite";

const BUILT_CLI = fileURLToPath(new URL("../../dist/cli.mjs", import.meta.url));
const SOURCE_CLI = fileURLToPath(new URL("../../src/main.ts", import.meta.url));

/** The CLI as published when built (`pnpm build`), otherwise this checkout's source. */
export const CLI = existsSync(BUILT_CLI) ? BUILT_CLI : SOURCE_CLI;

/**
 * A new folder whose path holds a space and an `&` (AC35): `pnpm.cmd` on
 * Windows must still get it as one argument.
 */
export function workspace(): string {
  // The long form of the temp folder: on a Windows CI runner tmpdir() is the
  // 8.3 short path (C:\Users\RUNNER~1\…), and the generated project's `@`
  // alias then points at a path Vite cannot serve.
  const temp = realpathSync.native(tmpdir());
  const folder = join(mkdtempSync(join(temp, "moarch-web-scaffold-")), "my space & co");
  mkdirSync(folder);
  return folder;
}

// What Vitest puts in its own environment for the code it tests. A project
// started from here must not inherit it: with NODE_ENV=test, Vite builds
// React's development bundle, and a project's own Vitest sees itself nested.
const VITEST_VARIABLES = /^(NODE_ENV|TEST|MODE|PROD|DEV|SSR|BASE_URL|VITEST.*)$/;

/**
 * The environment a person's terminal would give a project: this process's,
 * without Vitest's variables and the ones named in [unset], plus [extra].
 */
export function projectEnvironment(
  extra: Readonly<Record<string, string>> = {},
  unset: readonly string[] = [],
): Record<string, string> {
  const inherited = Object.entries(process.env).filter(
    (entry): entry is [string, string] =>
      entry[1] !== undefined && !VITEST_VARIABLES.test(entry[0]) && !unset.includes(entry[0]),
  );
  return { ...Object.fromEntries(inherited), ...extra };
}

/** Starts [command] with [env] as its whole environment, collecting its output. */
function startProcess(
  command: string,
  args: readonly string[],
  cwd: string,
  env: Readonly<Record<string, string>>,
): { child: ChildProcess; output: () => string } {
  const child = crossSpawn(command, [...args], { cwd, env, stdio: ["ignore", "pipe", "pipe"] });
  const chunks: Buffer[] = [];
  child.stdout.on("data", (chunk: Buffer) => chunks.push(chunk));
  child.stderr.on("data", (chunk: Buffer) => chunks.push(chunk));
  return { child, output: () => Buffer.concat(chunks).toString("utf8") };
}

/** Runs processes the way `spawnRunner` does, in [projectEnvironment]. */
export const projectRunner: ProcessRunner = {
  run(command, args, options): Promise<ProcessResult> {
    const { child, output } = startProcess(
      command,
      args,
      options.cwd,
      projectEnvironment(options.env),
    );
    return new Promise((resolve) => {
      child.on("error", (error: Error) => {
        resolve({
          exitCode: 127,
          output: error.message,
          missing: "code" in error && error.code === "ENOENT",
        });
      });
      child.on("close", (code: number | null) => {
        resolve({ exitCode: code ?? 1, output: output(), missing: false });
      });
    });
  },
};

/** Runs [command] in [cwd] and returns how it ended. */
export async function run(
  cwd: string,
  command: string,
  args: readonly string[],
  env: Readonly<Record<string, string>> = {},
): Promise<ProcessResult> {
  const result = await projectRunner.run(command, args, { cwd, env });
  // GitHub Actions makes Vitest and other tools print colour codes, which
  // split words such as "Tests  1 passed" for the assertions on output.
  return { ...result, output: stripVTControlCharacters(result.output) };
}

/** Runs [command], failing the test with its output unless it exits 0. */
export async function mustRun(
  cwd: string,
  command: string,
  args: readonly string[],
  env: Readonly<Record<string, string>> = {},
): Promise<string> {
  const result = await run(cwd, command, args, env);
  if (result.exitCode !== 0) {
    throw new Error(
      `\`${[command, ...args].join(" ")}\` exited ${String(result.exitCode)}:\n${result.output}`,
    );
  }
  return result.output;
}

/** Runs this checkout's moarch-web CLI. */
export function moarchWeb(
  cwd: string,
  args: readonly string[],
  env: Readonly<Record<string, string>> = {},
): Promise<ProcessResult> {
  return run(cwd, process.execPath, [CLI, ...args], env);
}

/** One request the stub API received. */
export interface ReceivedRequest {
  readonly method: string;
  readonly url: string;
  readonly headers: IncomingHttpHeaders;
  readonly bodyBytes: number;
}

/** The API description the stub serves at `/openapi.json`. */
export const STUB_OPENAPI = { openapi: "3.1.0", info: { title: "Stub", version: "1" }, paths: {} };

/** A stand-in API: records each request and answers with JSON; `/api/v1/slow` answers after 5 s. */
export class StubApi {
  readonly received: ReceivedRequest[] = [];
  private server: Server | undefined;

  /** Starts listening on a free port and returns its URL. */
  async start(): Promise<string> {
    this.server = createServer((request, response) => {
      let bodyBytes = 0;
      request.on("data", (chunk: Buffer) => {
        bodyBytes += chunk.byteLength;
      });
      request.on("end", () => {
        this.received.push({
          method: request.method ?? "",
          url: request.url ?? "",
          headers: request.headers,
          bodyBytes,
        });
        if (request.url === "/api/v1/slow") {
          setTimeout(() => response.end("{}"), 5_000);
          return;
        }
        if (request.url === "/openapi.json") {
          response.setHeader("Content-Type", "application/json");
          response.end(JSON.stringify(STUB_OPENAPI));
          return;
        }
        response.setHeader("Content-Type", "application/json");
        response.setHeader("Set-Cookie", "session=from-api");
        response.end(JSON.stringify({ status: "ok", url: request.url }));
      });
    });
    const server = this.server;
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    return `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
  }

  async stop(): Promise<void> {
    const server = this.server;
    if (server !== undefined) {
      server.closeAllConnections();
      await new Promise<void>((resolve) =>
        server.close(() => {
          resolve();
        }),
      );
    }
  }
}

/** A production server started for a test, and how to stop it. */
export interface RunningServer {
  readonly url: string;
  readonly output: () => string;
  stop(): Promise<void>;
}

/** Waits until [url] answers anything, or the process ends, or a minute passes. */
async function waitForServer(url: string, child: ChildProcess): Promise<void> {
  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      throw new Error(`The server exited with ${String(child.exitCode)} before answering.`);
    }
    try {
      await fetch(url, { signal: AbortSignal.timeout(2_000) });
      return;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
  }
  throw new Error(`Nothing answered at ${url} within a minute.`);
}

/** Starts `pnpm start` (the production build) in [root] on [port], with [env]. */
export async function startServer(
  root: string,
  port: number,
  env: Readonly<Record<string, string>>,
): Promise<RunningServer> {
  const { child, output } = startProcess(
    "pnpm",
    ["start"],
    root,
    projectEnvironment({ PORT: String(port), ...env }),
  );
  const url = `http://localhost:${String(port)}`;
  try {
    await waitForServer(url, child);
  } catch (error) {
    await stopProcessTree(child);
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(`${reason}\nThe server said:\n${output()}`, { cause: error });
  }
  return {
    url,
    output,
    stop: () => stopProcessTree(child),
  };
}

/** Stops [child] and whatever it started (pnpm starts node). */
export async function stopProcessTree(child: ChildProcess): Promise<void> {
  if (child.exitCode !== null || child.pid === undefined) {
    return;
  }
  const exited = new Promise<void>((resolve) =>
    child.once("exit", () => {
      resolve();
    }),
  );
  if (process.platform === "win32") {
    spawn("taskkill", ["/pid", String(child.pid), "/T", "/F"]);
  } else {
    child.kill("SIGTERM");
  }
  await exited;
}

/**
 * Runs [command] with the variables in [unset] removed from the environment,
 * and stops it after [timeoutMs]: a server that should refuse to start but
 * does not would otherwise run until the suite's own timeout.
 */
export async function runWithout(
  cwd: string,
  command: string,
  args: readonly string[],
  unset: readonly string[],
  timeoutMs: number,
): Promise<{
  readonly exitCode: number | null;
  readonly timedOut: boolean;
  readonly output: string;
}> {
  const { child, output } = startProcess(command, args, cwd, projectEnvironment({}, unset));
  const exited = new Promise<number | null>((resolve) => child.once("close", resolve));
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    void stopProcessTree(child);
  }, timeoutMs);
  const exitCode = await exited;
  clearTimeout(timer);
  return { exitCode, timedOut, output: output() };
}

/** A port no one is listening on right now. */
export async function freePort(): Promise<number> {
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = (server.address() as AddressInfo).port;
  await new Promise<void>((resolve) =>
    server.close(() => {
      resolve();
    }),
  );
  return port;
}
