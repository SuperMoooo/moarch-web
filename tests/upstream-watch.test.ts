// AC33's upstream watch: today's upstream is compared with the stored
// snapshot of upstream, file by file, and never with moarch-web's templates.
// Sources here write fixed files, so no initializer or network is involved.
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import {
  SNAPSHOT_ROOT,
  UPSTREAM_SOURCES,
  formatReport,
  normalisePackageJson,
  watchUpstream,
  type UpstreamSource,
} from "../scripts/upstream-watch.ts";

/** A source that writes [files] as today's upstream. */
function fixedSource(id: string, files: Readonly<Record<string, string>>): UpstreamSource {
  return {
    id,
    packageName: `${id}-package`,
    files: Object.keys(files),
    generate: (folder): Promise<void> => {
      for (const [path, content] of Object.entries(files)) {
        mkdirSync(dirname(join(folder, path)), { recursive: true });
        writeFileSync(join(folder, path), content);
      }
      return Promise.resolve();
    },
  };
}

/** A snapshot folder holding [files] under [sourceId]. */
function snapshot(sourceId: string, files: Readonly<Record<string, string>>): string {
  const root = mkdtempSync(join(tmpdir(), "moarch-web-snapshot-"));
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(root, sourceId, path)), { recursive: true });
    writeFileSync(join(root, sourceId, path), content);
  }
  return root;
}

const latestVersion = (): Promise<string> => Promise.resolve("1.0.0");

describe("the upstream watch (AC33)", () => {
  it("reports exactly the file that differs from the snapshot", async () => {
    const snapshotRoot = snapshot("vite", { "vite.config.ts": "one\n", "index.html": "<html>\n" });
    const source = fixedSource("vite", { "vite.config.ts": "two\n", "index.html": "<html>\n" });

    const result = await watchUpstream({
      sources: [source],
      snapshotRoot,
      latestVersion,
      update: false,
    });

    expect(
      result.differences.map(({ source, path, change }) => ({ source, path, change })),
    ).toEqual([{ source: "vite", path: "vite.config.ts", change: "changed" }]);
    expect(result.differences[0]?.diff).toContain("- one");
    expect(result.differences[0]?.diff).toContain("+ two");
  });

  it("reports nothing when upstream is identical to the snapshot", async () => {
    const files = { "vite.config.ts": "same\n", "src/main.tsx": "same too\n" };

    const result = await watchUpstream({
      sources: [fixedSource("vite", files)],
      snapshotRoot: snapshot("vite", files),
      latestVersion,
      update: false,
    });

    expect(result.differences).toEqual([]);
  });

  it("compares with the snapshot of upstream, never with moarch-web's templates", async () => {
    const snapshotButton = readFileSync(join(SNAPSHOT_ROOT, "shadcn/ui/button.tsx"), "utf8");
    const templateButton = readFileSync(
      fileURLToPath(new URL("../templates/ui-shadcn/button.tsx.eta", import.meta.url)),
      "utf8",
    );
    expect(templateButton).not.toBe(snapshotButton);

    const result = await watchUpstream({
      sources: [fixedSource("shadcn", { "ui/button.tsx": snapshotButton })],
      snapshotRoot: SNAPSHOT_ROOT,
      latestVersion,
      update: false,
    });

    expect(result.differences).toEqual([]);
  });

  it("reports a watched file upstream added or removed", async () => {
    const snapshotRoot = snapshot("next", { "next.config.ts": "config\n" });
    const source = fixedSource("next", { "postcss.config.mjs": "plugins\n" });

    const result = await watchUpstream({
      sources: [{ ...source, files: ["next.config.ts", "postcss.config.mjs"] }],
      snapshotRoot,
      latestVersion,
      update: false,
    });

    expect(result.differences.map(({ path, change }) => ({ path, change }))).toEqual([
      { path: "next.config.ts", change: "removed" },
      { path: "postcss.config.mjs", change: "added" },
    ]);
  });

  it("ignores a patch release in package.json, and reports a new major or package", () => {
    const reviewed = JSON.stringify({ dependencies: { react: "^19.3.1", "radix-ui": "^0.4.2" } });

    expect(
      normalisePackageJson(
        JSON.stringify({ dependencies: { react: "^19.3.9", "radix-ui": "^0.4.7" } }),
      ),
    ).toBe(normalisePackageJson(reviewed));
    expect(
      normalisePackageJson(
        JSON.stringify({ dependencies: { react: "^20.0.0", "radix-ui": "^0.4.2" } }),
      ),
    ).not.toBe(normalisePackageJson(reviewed));
    expect(
      normalisePackageJson(
        JSON.stringify({ dependencies: { react: "^19.3.1", "radix-ui": "^0.5.0" } }),
      ),
    ).not.toBe(normalisePackageJson(reviewed));
  });

  it("with --update, stores today's files so the next run finds nothing", async () => {
    const snapshotRoot = snapshot("vite", { "vite.config.ts": "old\n" });
    const source = fixedSource("vite", { "vite.config.ts": "new\r\n" });

    await watchUpstream({ sources: [source], snapshotRoot, latestVersion, update: true });
    const next = await watchUpstream({
      sources: [source],
      snapshotRoot,
      latestVersion,
      update: false,
    });

    expect(readFileSync(join(snapshotRoot, "vite/vite.config.ts"), "utf8")).toBe("new\n");
    expect(JSON.parse(readFileSync(join(snapshotRoot, "versions.json"), "utf8"))).toEqual({
      "vite-package": "1.0.0",
    });
    expect(next.differences).toEqual([]);
  });

  it("names each changed file and both versions in the report", () => {
    const report = formatReport(
      {
        differences: [
          { source: "vite", path: "vite.config.ts", change: "changed", diff: "-one\n+two\n" },
        ],
        versions: { "create-vite": "10.0.0" },
      },
      { "create-vite": "9.4.0" },
    );

    expect(report).toContain("## vite: `vite.config.ts` changed");
    expect(report).toContain("9.4.0 at the last review, 10.0.0 today");
    expect(report).toContain("pnpm upstream:watch --update");
  });

  it("has a snapshot for every file it watches", () => {
    const missing = UPSTREAM_SOURCES.flatMap((source) =>
      source.files.map((path) => join(source.id, path)),
    ).filter((path) => {
      try {
        readFileSync(join(SNAPSHOT_ROOT, path));
        return false;
      } catch {
        return true;
      }
    });

    expect(missing).toEqual([]);
  });
});
