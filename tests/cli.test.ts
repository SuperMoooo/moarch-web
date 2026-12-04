import { existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import packageJson from "../package.json" with { type: "json" };
import { runCli } from "../src/cli.ts";
import { readManifest } from "../src/manifest.ts";
import { RecordingRunner, noTerminal, outsideAnyRepository } from "./fakes.ts";

function environment(cwd: string = tmpdir()): Parameters<typeof runCli>[1] {
  return { cwd, runner: new RecordingRunner(outsideAnyRepository), terminal: noTerminal };
}

describe("the moarch-web command", () => {
  it("prints its version for --version", async () => {
    const result = await runCli(["--version"], environment());

    expect(result.exitCode).toBe(0);
    expect(result.output.trim()).toBe(packageJson.version);
    expect(packageJson.version).toBe("0.1.2");
  });

  it("lists its commands for --help", async () => {
    const result = await runCli(["--help"], environment());

    expect(result.exitCode).toBe(0);
    for (const command of ["init", "create", "update", "doctor"]) {
      expect(result.output).toContain(command);
    }
  });
});

describe("moarch-web init's flags", () => {
  it("passes the name, --framework and --no-install through", async () => {
    const cwd = mkdtempSync(join(tmpdir(), "moarch-web-cli-"));

    const result = await runCli(
      ["init", "shop", "--framework", "next", "--no-install"],
      environment(cwd),
    );

    expect(result.exitCode).toBe(0);
    expect(readManifest(join(cwd, "shop")).framework).toBe("next");
  });

  it("writes nothing with --dry-run", async () => {
    const cwd = mkdtempSync(join(tmpdir(), "moarch-web-cli-"));

    const result = await runCli(
      ["init", "shop", "--framework", "vite", "--dry-run"],
      environment(cwd),
    );

    expect(result.exitCode).toBe(0);
    expect(existsSync(join(cwd, "shop"))).toBe(false);
  });

  it("exits 1 for --all without --framework", async () => {
    const result = await runCli(["init", "shop", "--all"], environment());

    expect(result.exitCode).toBe(1);
    expect(result.output).toContain("--framework vite|start|next");
  });
});

describe("a folder where moarch-web expects a file", () => {
  const MOARCH_WEB_MODULES = fileURLToPath(new URL("../node_modules", import.meta.url));

  it("stops init with a message naming the path", async () => {
    const cwd = mkdtempSync(join(tmpdir(), "moarch-web-cli-"));
    mkdirSync(join(cwd, "shop", ".editorconfig"), { recursive: true });

    const result = await runCli(
      ["init", "shop", "--framework", "vite", "--no-install"],
      environment(cwd),
    );

    expect(result.exitCode).toBe(1);
    expect(result.output).toContain(".editorconfig is a folder");
    expect(existsSync(join(cwd, "shop", ".moarch-web.yaml"))).toBe(false);
  });

  it("stops update with a message naming the path", async () => {
    const cwd = mkdtempSync(join(tmpdir(), "moarch-web-cli-"));
    await runCli(["init", "shop", "--framework", "vite", "--no-install"], environment(cwd));
    const root = join(cwd, "shop");
    symlinkSync(MOARCH_WEB_MODULES, join(root, "node_modules"), "junction");
    rmSync(join(root, "src/lib/cn.ts"));
    mkdirSync(join(root, "src/lib/cn.ts"));

    const result = await runCli(["update"], environment(root));

    expect(result.exitCode).toBe(1);
    expect(result.output).toContain("cn.ts is a folder");
  });

  it("stops doctor with a message naming the path", async () => {
    const cwd = mkdtempSync(join(tmpdir(), "moarch-web-cli-"));
    await runCli(["init", "shop", "--framework", "vite", "--no-install"], environment(cwd));
    const root = join(cwd, "shop");
    rmSync(join(root, ".nvmrc"));
    mkdirSync(join(root, ".nvmrc"));

    const result = await runCli(["doctor"], environment(root));

    expect(result.exitCode).toBe(1);
    expect(result.output).toContain(".nvmrc is a folder");
  });
});
