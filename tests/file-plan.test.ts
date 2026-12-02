import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import {
  AnchorNotFoundError,
  FilePlan,
  WriteFailedError,
  checkPlan,
  hasAnchor,
  insertAtAnchor,
  writePlan,
} from "../src/file-plan.ts";

function emptyFolder(): string {
  return mkdtempSync(join(tmpdir(), "moarch-web-plan-"));
}

function planOf(files: Record<string, string>): FilePlan {
  const plan = new FilePlan();
  for (const [path, content] of Object.entries(files)) {
    plan.add(path, content);
  }
  return plan;
}

function filesUnder(root: string): string[] {
  return readdirSync(root, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) =>
      join(entry.parentPath, entry.name)
        .slice(root.length + 1)
        .replaceAll("\\", "/"),
    )
    .sort();
}

describe("planning files", () => {
  it("refuses a path that leaves the project", () => {
    const plan = new FilePlan();
    expect(() => {
      plan.add("../outside.txt", "x");
    }).toThrow();
    expect(() => {
      plan.add("/etc/passwd", "x");
    }).toThrow();
    expect(() => {
      plan.add("src\\main.tsx", "x");
    }).toThrow();
  });
});

describe("checking a plan against the disk", () => {
  it("lists a different existing file as a conflict", () => {
    const root = emptyFolder();
    mkdirSync(join(root, "src"));
    writeFileSync(join(root, "src/main.tsx"), "mine\n");

    const check = checkPlan(planOf({ "src/main.tsx": "theirs\n", "a.ts": "a\n" }), root);

    expect(check.conflicts).toEqual(["src/main.tsx"]);
  });

  it("treats an identical file as no conflict, and does not write it again", () => {
    const root = emptyFolder();
    writeFileSync(join(root, "LICENSE"), "same\n");

    const check = checkPlan(planOf({ LICENSE: "same\n" }), root);

    expect(check.conflicts).toEqual([]);
    expect(check.identical).toEqual(["LICENSE"]);
    expect([...check.toWrite.keys()]).toEqual([]);
  });

  it("keeps an existing README and lists moarch-web's as skipped", () => {
    const root = emptyFolder();
    writeFileSync(join(root, "README.md"), "# Mine\n");

    const check = checkPlan(planOf({ "README.md": "# Theirs\n" }), root, {
      welcomeRepository: true,
    });

    expect(check.conflicts).toEqual([]);
    expect(check.skipped).toEqual(["README.md"]);
    expect(check.toWrite.has("README.md")).toBe(false);
  });

  it("appends the lines an existing .gitignore lacks, keeping its own", () => {
    const root = emptyFolder();
    writeFileSync(join(root, ".gitignore"), "node_modules\n.idea\n");

    const check = checkPlan(planOf({ ".gitignore": "node_modules\ndist\n.env\n" }), root, {
      welcomeRepository: true,
    });

    expect(check.conflicts).toEqual([]);
    expect(check.toWrite.get(".gitignore")).toBe("node_modules\n.idea\n\ndist\n.env\n");
  });

  it("treats a README or .gitignore as a conflict outside init's fresh-repository rule", () => {
    const root = emptyFolder();
    writeFileSync(join(root, "README.md"), "# Mine\n");

    expect(checkPlan(planOf({ "README.md": "# Theirs\n" }), root).conflicts).toEqual(["README.md"]);
  });

  it("never treats a planned edit as a conflict", () => {
    const root = emptyFolder();
    writeFileSync(join(root, "nav.ts"), "old\n");
    const plan = new FilePlan();
    plan.edit("nav.ts", "new\n");

    expect(checkPlan(plan, root).conflicts).toEqual([]);
  });

  it("refuses an edit of a path already planned as a new file, so an edit never replaces it", () => {
    const plan = new FilePlan();
    plan.add("src/testing/handlers/index.ts", "a new file\n");

    expect(() => {
      plan.edit("src/testing/handlers/index.ts", "an edit\n");
    }).toThrow("planned both as a new file and as an edit");
  });
});

describe("writing a plan", () => {
  it("writes every file, creating its folders", () => {
    const root = emptyFolder();
    const plan = planOf({ "a.txt": "a\n", "src/deep/b.ts": "b\n" });

    writePlan(checkPlan(plan, root), root);

    expect(filesUnder(root)).toEqual(["a.txt", "src/deep/b.ts"]);
    expect(readFileSync(join(root, "src/deep/b.ts"), "utf8")).toBe("b\n");
  });

  it("removes every file and folder it wrote when a write fails partway", () => {
    const root = emptyFolder();
    writeFileSync(join(root, "LICENSE"), "kept\n");
    writeFileSync(join(root, ".gitignore"), "mine\n");
    const files: Record<string, string> = { ".gitignore": "theirs\n" };
    for (let index = 1; index <= 12; index += 1) {
      files[`src/folder-${index}/file-${index}.ts`] = `${index}\n`;
    }
    let writes = 0;
    const failOnTenth = (path: string, content: string): void => {
      writes += 1;
      if (writes === 10) {
        throw new Error("ENOSPC: no space left on device");
      }
      writeFileSync(path, content);
    };

    expect(() => {
      writePlan(checkPlan(planOf(files), root, { welcomeRepository: true }), root, {
        writeFile: failOnTenth,
      });
    }).toThrow(WriteFailedError);

    expect(filesUnder(root)).toEqual([".gitignore", "LICENSE"]);
    expect(readFileSync(join(root, ".gitignore"), "utf8")).toBe("mine\n");
    expect(existsSync(join(root, "src"))).toBe(false);
  });
});

describe("anchors", () => {
  const navLinks = [
    "export const navLinks = [",
    '  { to: "/", label: "Home" },',
    "  // moarch:nav",
    "];",
    "",
  ].join("\n");

  it("inserts above the anchor with its indentation", () => {
    const result = insertAtAnchor(navLinks, "nav", '{ to: "/orders", label: "Orders" },', "nav.ts");

    expect(result).toBe(
      [
        "export const navLinks = [",
        '  { to: "/", label: "Home" },',
        '  { to: "/orders", label: "Orders" },',
        "  // moarch:nav",
        "];",
        "",
      ].join("\n"),
    );
  });

  it("inserts the same snippet only once", () => {
    const once = insertAtAnchor(navLinks, "nav", "{ a: 1 },", "nav.ts");
    expect(insertAtAnchor(once, "nav", "{ a: 1 },", "nav.ts")).toBe(once);
  });

  it("names the file, the anchor and the line to restore when the anchor is gone", () => {
    const withoutAnchor = navLinks.replace("  // moarch:nav\n", "");
    expect(hasAnchor(withoutAnchor, "nav")).toBe(false);

    try {
      insertAtAnchor(withoutAnchor, "nav", "{ a: 1 },", "src/components/layout/nav-links.ts");
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(AnchorNotFoundError);
      const message = (error as Error).message;
      expect(message).toContain("src/components/layout/nav-links.ts");
      expect(message).toContain("// moarch:nav");
    }
  });
});
