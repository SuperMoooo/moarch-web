import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";

import { afterEach, describe, expect, it, vi } from "vitest";

import { runInit, type InitEnvironment, type InitRequest } from "../src/commands/init.ts";
import { MANIFEST_FILE, hashContent, readManifest } from "../src/manifest.ts";
import { PROJECT_NAME_RULE } from "../src/naming.ts";
import { RecordedOutput } from "../src/output.ts";
import { packagesFor, planProject } from "../src/scaffold.ts";
import { defaultChecklist } from "../src/options.ts";
import {
  RecordingRunner,
  answeringTerminal,
  noTerminal,
  outsideAnyRepository,
  type ProcessScript,
} from "./fakes.ts";

function emptyFolder(): string {
  return mkdtempSync(join(tmpdir(), "moarch-web-init-"));
}

function filesUnder(root: string): string[] {
  if (!existsSync(root)) {
    return [];
  }
  return readdirSync(root, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => relative(root, join(entry.parentPath, entry.name)).replaceAll("\\", "/"))
    .sort();
}

function request(overrides: Partial<InitRequest> = {}): InitRequest {
  return {
    name: "shop",
    framework: "vite",
    all: false,
    dryRun: false,
    install: true,
    ...overrides,
  };
}

interface Run {
  readonly exitCode: number;
  readonly output: string;
  readonly runner: RecordingRunner;
}

async function init(
  cwd: string,
  overrides: Partial<InitRequest> = {},
  environment: Partial<InitEnvironment> = {},
  script: ProcessScript = outsideAnyRepository,
): Promise<Run> {
  const output = new RecordedOutput();
  const runner = new RecordingRunner(script);
  const exitCode = await runInit(request(overrides), {
    cwd,
    output,
    runner,
    terminal: noTerminal,
    ...environment,
  });
  return { exitCode, output: output.text, runner };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("init --dry-run (AC1)", () => {
  it("prints every file and package, writes nothing, and makes no request", async () => {
    const cwd = emptyFolder();
    const fetchSpy = vi.fn(() => Promise.reject(new Error("network is off in this test")));
    vi.stubGlobal("fetch", fetchSpy);

    const run = await init(cwd, { dryRun: true });

    expect(run.exitCode).toBe(0);
    expect(filesUnder(cwd)).toEqual([]);
    expect(run.runner.started).toEqual([]);
    expect(fetchSpy).not.toHaveBeenCalled();
    const options = { name: "shop", framework: "vite" as const, checklist: defaultChecklist() };
    for (const path of planProject(options).plan.files.keys()) {
      expect(run.output).toContain(path);
    }
    const { dependencies, devDependencies } = packagesFor(options);
    for (const name of [...Object.keys(dependencies), ...Object.keys(devDependencies)]) {
      expect(run.output).toContain(name);
    }
  });
});

describe("init --no-install (AC5, AC13)", () => {
  it("writes the files, .env and the manifest, and starts no process but git", async () => {
    const cwd = emptyFolder();

    const run = await init(cwd, { install: false });

    expect(run.exitCode).toBe(0);
    const root = join(cwd, "shop");
    expect(existsSync(join(root, "package.json"))).toBe(true);
    expect(existsSync(join(root, "src/main.tsx"))).toBe(true);
    expect(readFileSync(join(root, ".env"), "utf8")).toBe(
      readFileSync(join(root, ".env.example"), "utf8"),
    );
    expect(existsSync(join(root, MANIFEST_FILE))).toBe(true);
    expect(run.runner.started.every((started) => started.command === "git")).toBe(true);
  });

  it("writes byte-identical files when run twice with the same answers", async () => {
    const first = emptyFolder();
    const second = emptyFolder();

    await init(first, { install: false });
    await init(second, { install: false });

    const firstFiles = filesUnder(join(first, "shop"));
    expect(filesUnder(join(second, "shop"))).toEqual(firstFiles);
    for (const path of firstFiles) {
      expect(readFileSync(join(second, "shop", path), "utf8")).toBe(
        readFileSync(join(first, "shop", path), "utf8"),
      );
    }
  });

  it("records the project and a hash of each generated file, but not openapi.json or .env", async () => {
    const cwd = emptyFolder();

    await init(cwd, { install: false, framework: "start" });

    const root = join(cwd, "shop");
    const manifest = readManifest(root);
    expect(manifest).toMatchObject({ name: "shop", framework: "start", features: [] });
    expect(manifest.options).toEqual([...defaultChecklist()].sort());
    expect(manifest.hashes["src/router.tsx"]).toBe(
      hashContent(readFileSync(join(root, "src/router.tsx"), "utf8")),
    );
    expect(Object.keys(manifest.hashes)).not.toContain("openapi.json");
    expect(Object.keys(manifest.hashes)).not.toContain(".env");
    expect(Object.keys(manifest.hashes)).not.toContain("package.json");
  });
});

describe("names init refuses (AC6)", () => {
  it.each(["Shop", "my app", "../x", "a--b", "con", "react", "a".repeat(51)])(
    "refuses %s, prints the rule and writes nothing",
    async (name) => {
      const cwd = emptyFolder();

      const run = await init(cwd, { name });

      expect(run.exitCode).toBe(1);
      expect(run.output).toContain(PROJECT_NAME_RULE);
      expect(filesUnder(cwd)).toEqual([]);
    },
  );

  it("refuses the folder's name when it breaks the rule and no name is given", async () => {
    const cwd = join(emptyFolder(), "My App");
    mkdirSync(cwd);

    const run = await init(cwd, { name: undefined });

    expect(run.exitCode).toBe(1);
    expect(run.output).toContain(PROJECT_NAME_RULE);
    expect(filesUnder(cwd)).toEqual([]);
  });

  it("uses the current folder and its name when no name is given", async () => {
    const cwd = join(emptyFolder(), "store");
    mkdirSync(cwd);

    const run = await init(cwd, { name: undefined, install: false });

    expect(run.exitCode).toBe(0);
    expect(readManifest(cwd).name).toBe("store");
  });
});

describe("a folder that already holds files (AC7)", () => {
  it("lists a conflicting file, writes nothing and exits 1", async () => {
    const cwd = join(emptyFolder(), "shop");
    mkdirSync(join(cwd, "src"), { recursive: true });
    writeFileSync(join(cwd, "src/main.tsx"), "// someone else's app\n");

    const run = await init(cwd, { name: undefined });

    expect(run.exitCode).toBe(1);
    expect(run.output).toContain("src/main.tsx");
    expect(filesUnder(cwd)).toEqual(["src/main.tsx"]);
  });

  it("runs in a freshly created repository, keeping its README and .gitignore lines", async () => {
    const cwd = join(emptyFolder(), "shop");
    mkdirSync(join(cwd, ".git"), { recursive: true });
    writeFileSync(join(cwd, "LICENSE"), "MIT\n");
    writeFileSync(join(cwd, "README.md"), "# shop\n\nOur shop.\n");
    writeFileSync(join(cwd, ".gitignore"), "secrets/\n");
    const editorconfig = planProject({
      name: "shop",
      framework: "vite",
      checklist: defaultChecklist(),
    }).plan.files.get(".editorconfig");
    writeFileSync(join(cwd, ".editorconfig"), editorconfig ?? "");

    const run = await init(cwd, { name: undefined, install: false }, {}, (command, args) =>
      command === "git" && args[0] === "rev-parse" ? { output: `${cwd}\n` } : undefined,
    );

    expect(run.exitCode).toBe(0);
    expect(readFileSync(join(cwd, "README.md"), "utf8")).toBe("# shop\n\nOur shop.\n");
    const gitignore = readFileSync(join(cwd, ".gitignore"), "utf8");
    expect(gitignore.startsWith("secrets/\n")).toBe(true);
    expect(gitignore).toContain("node_modules/");
    expect(readFileSync(join(cwd, "LICENSE"), "utf8")).toBe("MIT\n");
  });
});

describe("the framework is never assumed (AC8)", () => {
  it("stops init --all with no --framework, naming the flag", async () => {
    const cwd = emptyFolder();

    const run = await init(cwd, { framework: undefined, all: true });

    expect(run.exitCode).toBe(1);
    expect(run.output).toContain("--framework vite|start|next");
    expect(filesUnder(cwd)).toEqual([]);
  });

  it("stops init with no terminal and no --framework, naming the flag", async () => {
    const cwd = emptyFolder();

    const run = await init(cwd, { framework: undefined });

    expect(run.exitCode).toBe(1);
    expect(run.output).toContain("--framework vite|start|next");
    expect(filesUnder(cwd)).toEqual([]);
  });

  it("refuses a framework it does not know", async () => {
    const cwd = emptyFolder();

    const run = await init(cwd, { framework: "remix" });

    expect(run.exitCode).toBe(1);
    expect(run.output).toContain("--framework vite|start|next");
  });

  it("asks a person at a terminal, and takes their options", async () => {
    const cwd = emptyFolder();

    const run = await init(
      cwd,
      { framework: undefined, install: false },
      { terminal: answeringTerminal("next", new Set(["ci"])) },
    );

    expect(run.exitCode).toBe(0);
    const manifest = readManifest(join(cwd, "shop"));
    expect(manifest.framework).toBe("next");
    expect(manifest.options).toEqual(["ci"]);
  });
});

describe("a write that fails partway (AC9)", () => {
  it("removes every file from the run and exits 1", async () => {
    const cwd = emptyFolder();
    let writes = 0;
    const writeFile = (path: string, content: string): void => {
      writes += 1;
      if (writes === 10) {
        throw new Error("disk full");
      }
      writeFileSync(path, content);
    };

    const run = await init(cwd, { install: false }, { writeFile });

    expect(run.exitCode).toBe(1);
    expect(run.output).toContain("disk full");
    expect(filesUnder(cwd)).toEqual([]);
    expect(existsSync(join(cwd, "shop"))).toBe(false);
  });
});

describe("git (AC12)", () => {
  it("runs git init outside a repository", async () => {
    const run = await init(emptyFolder(), { install: false });

    expect(run.runner.commandLines).toContain("git init");
  });

  it("inside another repository, runs neither git init nor lefthook install, and warns about workflows", async () => {
    const cwd = emptyFolder();
    const inOuterRepository: ProcessScript = (command, args) =>
      command === "git" && args[0] === "rev-parse" ? { output: `${cwd}\n` } : undefined;

    const run = await init(cwd, {}, {}, inOuterRepository);

    expect(run.exitCode).toBe(0);
    expect(run.runner.commandLines).not.toContain("git init");
    expect(run.runner.commandLines.some((line) => line.includes("lefthook install"))).toBe(false);
    expect(run.output).toContain("GitHub only runs workflows from the repository's root .github/");
  });

  it("warns and carries on when git is missing", async () => {
    const run = await init(emptyFolder(), { install: false }, {}, (command) =>
      command === "git" ? { exitCode: 127, missing: true } : undefined,
    );

    expect(run.exitCode).toBe(0);
    expect(run.output).toContain("git is not installed");
  });
});

describe("the install steps", () => {
  it("installs, generates the client and the routes, installs the hooks, formats, in that order", async () => {
    const run = await init(emptyFolder());

    expect(run.exitCode).toBe(0);
    expect(run.runner.commandLines.filter((line) => !line.startsWith("git"))).toEqual([
      "pnpm install",
      "pnpm api:generate",
      "pnpm routes",
      "pnpm exec lefthook install",
      "pnpm exec prettier --write .",
    ]);
  });

  it("does not generate routes on Next, which has none to generate", async () => {
    const run = await init(emptyFolder(), { framework: "next" });

    expect(run.runner.commandLines).not.toContain("pnpm routes");
  });

  it("records the hashes again after formatting, so a formatted file is not seen as edited", async () => {
    const cwd = emptyFolder();
    const root = join(cwd, "shop");
    const formatting: ProcessScript = (command, args) => {
      if (command === "pnpm" && args.includes("prettier")) {
        writeFileSync(join(root, "src/styles.css"), "/* formatted */\n");
      }
      return outsideAnyRepository(command, args);
    };

    await init(cwd, {}, {}, formatting);

    expect(readManifest(root).hashes["src/styles.css"]).toBe(hashContent("/* formatted */\n"));
  });

  it("keeps everything on disk when a step fails, naming the step and doctor --fix (AC11)", async () => {
    const cwd = emptyFolder();
    const offline: ProcessScript = (command, args) =>
      command === "pnpm" && args[0] === "install"
        ? { exitCode: 1, output: "ERR_PNPM_FETCH registry.npmjs.org unreachable" }
        : outsideAnyRepository(command, args);

    const run = await init(cwd, {}, {}, offline);

    expect(run.exitCode).toBe(1);
    expect(run.output).toContain("pnpm install");
    expect(run.output).toContain("ERR_PNPM_FETCH");
    expect(run.output).toContain("moarch-web doctor --fix");
    const root = join(cwd, "shop");
    expect(existsSync(join(root, MANIFEST_FILE))).toBe(true);
    expect(existsSync(join(root, ".env"))).toBe(true);
    expect(existsSync(join(root, "src/main.tsx"))).toBe(true);
  });

  it("says how to install pnpm when it is missing", async () => {
    const run = await init(emptyFolder(), {}, {}, (command, args) =>
      command === "pnpm" ? { exitCode: 127, missing: true } : outsideAnyRepository(command, args),
    );

    expect(run.exitCode).toBe(1);
    expect(run.output).toContain("corepack enable pnpm");
    expect(run.output).toContain("moarch-web doctor --fix");
  });

  it("prints the next steps", async () => {
    const run = await init(emptyFolder());

    expect(run.output).toContain("cd shop");
    expect(run.output).toContain("pnpm dev");
    expect(run.output).toContain("pnpm exec playwright install chromium");
    expect(run.output).toContain("pnpm api:pull");
    expect(run.output).toContain("moarch-web create feature <name>");
  });
});
