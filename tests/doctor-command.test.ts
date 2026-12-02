import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { stringify } from "yaml";
import { describe, expect, it } from "vitest";

import { runDoctor } from "../src/commands/doctor.ts";
import { runInit } from "../src/commands/init.ts";
import { MANIFEST_FILE, hashContent, readManifest } from "../src/manifest.ts";
import { RecordedOutput } from "../src/output.ts";
import {
  PNPM_VERSION,
  PRETTIER_TAILWIND_PLUGIN_VERSION,
  PRETTIER_VERSION,
} from "../src/package-versions.ts";
import { RecordingRunner, noTerminal, outsideAnyRepository, type ProcessScript } from "./fakes.ts";

async function uninstalledProject(): Promise<string> {
  const cwd = mkdtempSync(join(tmpdir(), "moarch-web-doctor-"));
  await runInit(
    { name: "shop", framework: "vite", all: true, dryRun: false, install: false },
    {
      cwd,
      output: new RecordedOutput(),
      runner: new RecordingRunner(outsideAnyRepository),
      terminal: noTerminal,
    },
  );
  return join(cwd, "shop");
}

function writeJson(path: string, value: unknown): void {
  writeFileSync(path, JSON.stringify(value));
}

/** What `pnpm install` leaves behind: node_modules, a matching lockfile, the pinned formatters. */
function simulateInstall(root: string): void {
  const packageJson = JSON.parse(readFileSync(join(root, "package.json"), "utf8")) as {
    dependencies: Record<string, string>;
    devDependencies: Record<string, string>;
  };
  const locked = (section: Record<string, string>): Record<string, unknown> =>
    Object.fromEntries(
      Object.entries(section).map(([name, range]) => [
        name,
        { specifier: range, version: range.replace(/^[\^~]/, "") },
      ]),
    );
  writeFileSync(
    join(root, "pnpm-lock.yaml"),
    stringify({
      lockfileVersion: "9.0",
      importers: {
        ".": {
          dependencies: locked(packageJson.dependencies),
          devDependencies: locked(packageJson.devDependencies),
        },
      },
    }),
  );
  for (const [name, version] of [
    ["prettier", PRETTIER_VERSION],
    ["prettier-plugin-tailwindcss", PRETTIER_TAILWIND_PLUGIN_VERSION],
  ] as const) {
    mkdirSync(join(root, "node_modules", name), { recursive: true });
    writeJson(join(root, "node_modules", name, "package.json"), { name, version });
  }
}

/** pnpm as a working machine would answer, doing what each command leaves on disk. */
function workingPnpm(
  root: string,
  formatted: (path: string) => void = () => undefined,
): ProcessScript {
  return (command, args) => {
    if (command !== "pnpm") {
      return undefined;
    }
    switch (args.join(" ")) {
      case "--version":
        return { output: `${PNPM_VERSION}\n` };
      case "install":
        simulateInstall(root);
        return undefined;
      case "api:generate":
        mkdirSync(join(root, "src/lib/api/generated"), { recursive: true });
        writeFileSync(join(root, "src/lib/api/generated/sdk.gen.ts"), "export {};\n");
        return undefined;
      case "exec prettier --write .":
        formatted(root);
        return undefined;
      default:
        return undefined;
    }
  };
}

async function doctor(
  root: string,
  fix: boolean,
  script: ProcessScript,
): Promise<{ exitCode: number; output: string; runner: RecordingRunner }> {
  const output = new RecordedOutput();
  const runner = new RecordingRunner(script);
  const exitCode = await runDoctor({ fix }, { cwd: root, output, runner, nodeVersion: "v24.21.0" });
  return { exitCode, output: output.text, runner };
}

describe("doctor", () => {
  it("reports a project that was never installed, and exits 1", async () => {
    const root = await uninstalledProject();

    const run = await doctor(root, false, workingPnpm(root));

    expect(run.exitCode).toBe(1);
    expect(run.output).toContain("not installed");
    expect(run.output).toContain("doctor --fix");
  });

  it("finishes the setup with --fix, then finds nothing wrong (AC11)", async () => {
    const root = await uninstalledProject();

    const run = await doctor(root, true, workingPnpm(root));

    expect(
      run.runner.commandLines.filter(
        (line) => !line.includes("--version") && !line.includes("api:check"),
      ),
    ).toEqual(["pnpm install", "pnpm api:generate", "pnpm routes", "pnpm exec prettier --write ."]);
    expect(run.exitCode).toBe(0);
    expect(run.output).toContain("No problems found.");
  });

  it("records the untouched files again after formatting them", async () => {
    const root = await uninstalledProject();
    const formatStyles = (projectRoot: string): void => {
      writeFileSync(join(projectRoot, "src/styles.css"), "/* formatted */\n");
    };

    await doctor(root, true, workingPnpm(root, formatStyles));

    expect(readManifest(root).hashes["src/styles.css"]).toBe(hashContent("/* formatted */\n"));
  });

  it("leaves what needs a decision listed after --fix, and exits 1", async () => {
    const root = await uninstalledProject();
    const navLinks = join(root, "src/components/layout/nav-links.ts");
    writeFileSync(navLinks, readFileSync(navLinks, "utf8").replace("// moarch:nav", ""));

    const run = await doctor(root, true, workingPnpm(root));

    expect(run.exitCode).toBe(1);
    expect(run.output.split("Checking again:")[1]).toContain("// moarch:nav");
  });

  it("refuses a folder that is not a moarch-web project", async () => {
    const root = mkdtempSync(join(tmpdir(), "moarch-web-doctor-"));

    const run = await doctor(root, false, workingPnpm(root));

    expect(run.exitCode).toBe(1);
    expect(run.output).toContain(MANIFEST_FILE);
  });

  it("never sends terminal escape codes from a cloned project's files to the terminal (U26)", async () => {
    const root = await uninstalledProject();
    simulateInstall(root);
    // An OSC 52 clipboard write, then a screen clear, in the pinned pnpm version.
    const escapes = "\u001b]52;c;cHduZWQ=\u0007\u001b[2J";
    const packageJsonPath = join(root, "package.json");
    const packageJson = JSON.parse(readFileSync(packageJsonPath, "utf8")) as object;
    writeJson(packageJsonPath, { ...packageJson, packageManager: `pnpm@9.0.0${escapes}` });

    const run = await doctor(root, false, workingPnpm(root));

    expect(run.output).toContain("pnpm 9.0.0");
    expect(Array.from(run.output).filter(isControlCharacter)).toEqual([]);
  });
});

/** A control character other than the line break between findings. */
function isControlCharacter(character: string): boolean {
  const code = character.codePointAt(0) ?? 0;
  return character !== "\n" && (code < 0x20 || (code >= 0x7f && code <= 0x9f));
}
