// AC31, the part that needs no install: the files of the AI agent guide and
// the editor settings, rendered for every framework, say what the spec says.
// (The after-edit hook's behaviour is run for real in tests/scaffold/.)
import { describe, expect, it } from "vitest";

import { defaultChecklist, type Framework } from "../src/options.ts";
import { planProject } from "../src/scaffold.ts";

const FRAMEWORK_IDS: readonly Framework[] = ["vite", "start", "next"];

function renderedFiles(framework: Framework): ReadonlyMap<string, string> {
  return planProject({ name: "shop", framework, checklist: defaultChecklist() }).plan.files;
}

function fileOf(framework: Framework, path: string): string {
  const content = renderedFiles(framework).get(path);
  if (content === undefined) {
    throw new Error(`${path} is not rendered for ${framework}`);
  }
  return content;
}

interface ClaudeSettings {
  readonly permissions: { readonly allow: readonly string[]; readonly deny: readonly string[] };
  readonly hooks: {
    readonly PostToolUse: readonly {
      readonly matcher: string;
      readonly hooks: readonly { readonly type: string; readonly command: string }[];
    }[];
  };
}

/** Parses JSON text; throws when it is not JSON. */
function parseJson(text: string): unknown {
  return JSON.parse(text);
}

function claudeSettings(framework: Framework): ClaudeSettings {
  return JSON.parse(fileOf(framework, ".claude/settings.json")) as ClaudeSettings;
}

/** The path inside `Read(...)` or `Edit(...)` as a regular expression: `*` stays in one folder, `**` crosses them. */
function denyPattern(rule: string): { tool: string; matcher: RegExp } | undefined {
  const parsed = /^(Read|Edit)\(\.\/(.+)\)$/.exec(rule);
  if (parsed === null) {
    return undefined;
  }
  const [, tool = "", glob = ""] = parsed;
  const source = glob
    .replace(/[.+^${}()|[\]\\]/g, "\\$&")
    .replace(/\*\*/g, "<any-depth>")
    .replace(/\*/g, "[^/]*")
    .replace(/<any-depth>/g, ".*");
  return { tool, matcher: new RegExp(`^${source}$`) };
}

function isDenied(framework: Framework, tool: "Read" | "Edit", path: string): boolean {
  return claudeSettings(framework)
    .permissions.deny.map(denyPattern)
    .some((rule) => rule?.tool === tool && rule.matcher.test(path));
}

describe.each(FRAMEWORK_IDS)("the agent guide on %s (AC31)", (framework) => {
  it("parses, and allows pnpm check without a prompt", () => {
    expect(claudeSettings(framework).permissions.allow).toContain("Bash(pnpm check)");
  });

  it("allows no command whose arguments an agent chooses, which could read .env.local", () => {
    const allowed = claudeSettings(framework).permissions.allow;

    // `pnpm test --config .env.local` would print parts of a secret file.
    expect(allowed.filter((rule) => rule.includes("*"))).toEqual([]);
  });

  it("denies reading .env, .env.local and .env.*.local, but not .env.example", () => {
    for (const secret of [".env", ".env.local", ".env.production.local", ".env.test.local"]) {
      expect(isDenied(framework, "Read", secret), secret).toBe(true);
    }
    expect(isDenied(framework, "Read", ".env.example")).toBe(false);
  });

  it("denies editing the generated client and the manifest", () => {
    expect(isDenied(framework, "Edit", "src/lib/api/generated/sdk.gen.ts")).toBe(true);
    expect(isDenied(framework, "Edit", "src/lib/api/generated/deep/types.gen.ts")).toBe(true);
    expect(isDenied(framework, "Edit", ".moarch-web.yaml")).toBe(true);
    expect(isDenied(framework, "Edit", "src/features/orders/index.ts")).toBe(false);
  });

  it("runs node .claude/hooks/format-edited-file.mjs after an edit", () => {
    const commands = claudeSettings(framework).hooks.PostToolUse.flatMap((entry) =>
      entry.hooks.map((hook) => hook.command),
    );
    expect(commands).toEqual(["node .claude/hooks/format-edited-file.mjs"]);
    expect(renderedFiles(framework).has(".claude/hooks/format-edited-file.mjs")).toBe(true);
  });

  it("parses .gemini/settings.json", () => {
    expect(() => parseJson(fileOf(framework, ".gemini/settings.json"))).not.toThrow();
  });

  it("gives every skill a frontmatter with a name and a description, in both folders", () => {
    const skillPaths = [...renderedFiles(framework).keys()].filter((path) =>
      path.endsWith("/SKILL.md"),
    );
    expect(skillPaths.length).toBeGreaterThanOrEqual(10);
    for (const path of skillPaths) {
      const frontmatter = /^---\n([\s\S]*?)\n---\n/.exec(fileOf(framework, path));
      expect(frontmatter, path).not.toBeNull();
      const lines = (frontmatter?.[1] ?? "").split("\n");
      const name = lines.find((line) => line.startsWith("name: "));
      const description = lines.find((line) => line.startsWith("description: "));
      expect(name, path).toBeDefined();
      expect(description, path).toBeDefined();
      // The folder is the skill's name.
      expect(path.split("/")[2], path).toBe(name?.slice("name: ".length));
      // A description is one JSON string literal, so it is valid YAML too.
      expect(() => parseJson(description?.slice("description: ".length) ?? ""), path).not.toThrow();
    }
    const agentSkills = skillPaths.filter((path) => path.startsWith(".agents/skills/"));
    const claudeSkills = skillPaths.filter((path) => path.startsWith(".claude/skills/"));
    expect(claudeSkills.map((path) => path.replace(".claude/", ""))).toEqual(
      agentSkills.map((path) => path.replace(".agents/", "")),
    );
  });
});

describe.each(FRAMEWORK_IDS)("the editor settings on %s (AC31)", (framework) => {
  it("sets Prettier as the formatter, format on save, and ESLint fixes on save", () => {
    const settings = JSON.parse(fileOf(framework, ".vscode/settings.json")) as Record<
      string,
      unknown
    >;
    expect(settings["editor.defaultFormatter"]).toBe("esbenp.prettier-vscode");
    expect(settings["editor.formatOnSave"]).toBe(true);
    expect(settings["editor.codeActionsOnSave"]).toMatchObject({
      "source.fixAll.eslint": "explicit",
    });
  });
});

describe("the agent guide on the TanStack frameworks (AC31)", () => {
  it.each(["vite", "start"] as const)("denies editing routeTree.gen.ts on %s", (framework) => {
    expect(isDenied(framework, "Edit", "src/routeTree.gen.ts")).toBe(true);
  });
});
