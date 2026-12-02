import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, isAbsolute, join, relative } from "node:path";

import { describe, expect, it } from "vitest";

import { childEnvironment, findOnPath, spawnRunner } from "../src/processes.ts";

describe("running a process", () => {
  it("passes arguments as they are, in a folder whose path has a space and an &", async () => {
    const folder = join(mkdtempSync(join(tmpdir(), "moarch web & co ")), "my app & more");
    mkdirSync(folder);
    const hostileArgument = 'a & b | c > d "e" %PATH% ^f';

    const result = await spawnRunner.run(
      process.execPath,
      ["-e", "console.log(process.argv[1]); console.log(process.cwd())", hostileArgument],
      { cwd: folder },
    );

    expect(result.exitCode).toBe(0);
    expect(result.output.split(/\r?\n/).slice(0, 2)).toEqual([hostileArgument, folder]);
  });

  it.runIf(process.platform === "win32")(
    "passes arguments through a .cmd shim, as pnpm.cmd is started, without cmd.exe reading them",
    async () => {
      const folder = join(mkdtempSync(join(tmpdir(), "moarch web & co ")), "bin & tools");
      mkdirSync(folder);
      const shim = join(folder, "echo-args.cmd");
      writeFileSync(shim, `@"${process.execPath}" -e "console.log(process.argv[1])" %*\r\n`);
      const hostileArgument = "my app & echo INJECTED";

      const result = await spawnRunner.run(shim, [hostileArgument], { cwd: folder });

      expect(result.exitCode).toBe(0);
      expect(result.output.trim()).toBe(hostileArgument);
    },
  );

  it("reports a command that is not installed as missing", async () => {
    const result = await spawnRunner.run("moarch-web-no-such-command", ["--version"], {
      cwd: tmpdir(),
    });

    expect(result.missing).toBe(true);
    expect(result.exitCode).not.toBe(0);
  });

  it("never reports an installed command as missing because a command inside it was", async () => {
    // What a pnpm script prints on Windows when a tool it calls is not installed.
    const result = await spawnRunner.run(
      process.execPath,
      [
        "-e",
        "console.error(\"'openapi-ts' is not recognized as an internal or external command\"); process.exit(1)",
      ],
      { cwd: tmpdir() },
    );

    expect(result).toMatchObject({ exitCode: 1, missing: false });
  });

  it("reports a failing command's exit code and output", async () => {
    const result = await spawnRunner.run(
      process.execPath,
      ["-e", "console.error('broke'); process.exit(3)"],
      { cwd: tmpdir() },
    );

    expect(result).toMatchObject({ exitCode: 3, missing: false });
    expect(result.output).toContain("broke");
  });
});

describe("finding a command", () => {
  it("finds a command in the PATH folders, in order, with the extensions Windows tries", () => {
    const first = mkdtempSync(join(tmpdir(), "moarch-web-path-"));
    const second = mkdtempSync(join(tmpdir(), "moarch-web-path-"));
    const notListed = mkdtempSync(join(tmpdir(), "moarch-web-planted-"));
    writeFileSync(join(first, "tool.cmd"), "");
    writeFileSync(join(second, "tool.cmd"), "");
    writeFileSync(join(notListed, "other.cmd"), "");
    const env = { Path: [first, second].join(delimiter), PATHEXT: ".exe;.cmd" };

    expect(findOnPath("tool", env, "win32")).toBe(join(first, "tool.cmd"));
    expect(findOnPath("other", env, "win32")).toBeUndefined();
  });

  it("skips an empty or relative PATH entry, which means the current folder", () => {
    // The folder lives under the working directory, not the temp folder: on a
    // Windows CI runner the checkout is on D: and the temp folder on C:, and
    // across drives path.relative returns an absolute path, which would not
    // test a relative entry at all.
    const folder = mkdtempSync(join(process.cwd(), ".moarch-web-path-"));
    try {
      writeFileSync(join(folder, "tool"), "");
      const relativeEntry = relative(process.cwd(), folder);
      expect(isAbsolute(relativeEntry)).toBe(false);

      expect(
        findOnPath("tool", { PATH: [".", "", relativeEntry].join(delimiter) }, "linux"),
      ).toBeUndefined();
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  });

  it("does not look up a relative path such as ./git", () => {
    expect(findOnPath("./git", { PATH: tmpdir() }, "linux")).toBeUndefined();
    expect(findOnPath(".\\git", { Path: tmpdir() }, "win32")).toBeUndefined();
  });
});

describe("the environment a child process gets (U20)", () => {
  it("tells cmd.exe on Windows never to look in the project folder for a bare name", () => {
    expect(childEnvironment({ CI: "1" }, "win32")).toMatchObject({
      CI: "1",
      NoDefaultCurrentDirectoryInExePath: "1",
    });
  });

  it("replaces a value the parent spelled another way, so Windows sees one entry", () => {
    const env = childEnvironment({ NODEFAULTCURRENTDIRECTORYINEXEPATH: "0" }, "win32");

    const entries = Object.entries(env).filter(
      ([name]) => name.toUpperCase() === "NODEFAULTCURRENTDIRECTORYINEXEPATH",
    );
    expect(entries).toEqual([["NoDefaultCurrentDirectoryInExePath", "1"]]);
  });

  it("adds nothing on Linux and macOS, where a bare name is never looked up in the current folder", () => {
    expect(childEnvironment({}, "linux")).toEqual({ ...process.env });
  });
});
