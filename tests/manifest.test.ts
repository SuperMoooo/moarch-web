import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import {
  MANIFEST_FILE,
  ManifestError,
  hashContent,
  isWrittenByNewerVersion,
  parseManifest,
  readManifest,
  serializeManifest,
  writeManifest,
  type Manifest,
} from "../src/manifest.ts";

const MANIFEST: Manifest = {
  name: "shop",
  framework: "start",
  options: ["shadcn", "ci", "ai"],
  features: ["orders", "billing"],
  generatedWith: "0.1.0",
  hashes: {
    "src/styles.css": hashContent("b"),
    ".gitignore": hashContent("a"),
  },
};

function emptyFolder(): string {
  return mkdtempSync(join(tmpdir(), "moarch-web-manifest-"));
}

describe("the manifest's text", () => {
  it("reads back exactly what was written", () => {
    expect(parseManifest(serializeManifest(MANIFEST))).toEqual({
      ...MANIFEST,
      options: ["ai", "ci", "shadcn"],
      features: ["billing", "orders"],
    });
  });

  it("keeps options, features and hashes sorted, one per line, so two branches merge cleanly", () => {
    const text = serializeManifest(MANIFEST);

    expect(text).toContain("features:\n  - billing\n  - orders\n");
    expect(text).toContain("options:\n  - ai\n  - ci\n  - shadcn\n");
    expect(text.indexOf(".gitignore:")).toBeLessThan(text.indexOf("src/styles.css:"));
    expect(text).toContain("generated_with: 0.1.0\n");
  });

  it("writes an empty feature list for a new project", () => {
    expect(serializeManifest({ ...MANIFEST, features: [] })).toContain("features: []\n");
  });

  it("is byte-identical for the same project", () => {
    expect(serializeManifest(MANIFEST)).toBe(serializeManifest({ ...MANIFEST }));
  });
});

describe("hashes", () => {
  it("ignore line endings, so a Windows checkout does not look edited", () => {
    expect(hashContent("a\r\nb\r\n")).toBe(hashContent("a\nb\n"));
  });

  it("differ when the content differs", () => {
    expect(hashContent("a")).not.toBe(hashContent("b"));
    expect(hashContent("a")).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe("a manifest that cannot be trusted", () => {
  it.each([
    ["text that is not YAML", "name: [unclosed"],
    ["a list instead of a map", "- name\n"],
    ["no name", serializeManifest(MANIFEST).replace("name: shop\n", "")],
    ["an invalid name", serializeManifest(MANIFEST).replace("name: shop", "name: ../shop")],
    [
      "an unknown framework",
      serializeManifest(MANIFEST).replace("framework: start", "framework: remix"),
    ],
    ["an unknown option", serializeManifest(MANIFEST).replace("  - ci\n", "  - kubernetes\n")],
    [
      "a feature with an invalid name",
      serializeManifest(MANIFEST).replace("  - orders\n", "  - Orders\n"),
    ],
    [
      "a hash that is not one",
      serializeManifest(MANIFEST).replace(/(src\/styles\.css: )\w+/, "$1oops"),
    ],
    [
      "a hashed path outside the project",
      serializeManifest(MANIFEST).replace(".gitignore:", "../x:"),
    ],
    ["no version", serializeManifest(MANIFEST).replace("generated_with: 0.1.0\n", "")],
  ])("is refused when it has %s", (_case, text) => {
    expect(() => parseManifest(text)).toThrow(ManifestError);
  });

  it.each([
    // YAML's "\e" is ESC and "\a" is BEL: an OSC 52 clipboard write, then a CSI screen clear.
    [
      "the name",
      (text: string): string => text.replace(/^name: .*$/m, 'name: "\\e]52;c;cHduZWQ=\\a"'),
    ],
    ["an option", (text: string): string => text.replace(/^options:$/m, 'options:\n  - "\\e[2J"')],
  ])("never echoes terminal control codes from %s in its message", (_case, corrupt) => {
    const text = corrupt(serializeManifest(MANIFEST));

    let message = "";
    try {
      parseManifest(text);
    } catch (error) {
      message = error instanceof Error ? error.message : "";
    }

    // ESC, BEL and the one-byte CSI: what starts or ends an escape sequence.
    const escapeCharacters = Array.from(message).filter((character) =>
      [0x1b, 0x07, 0x9b].includes(character.codePointAt(0) ?? 0),
    );
    expect(message).not.toBe("");
    expect(escapeCharacters).toEqual([]);
  });

  it("is refused, naming the file, in a folder that is not a moarch-web project", () => {
    expect(() => readManifest(emptyFolder())).toThrow(/\.moarch-web\.yaml/);
  });
});

describe("reading and writing on disk", () => {
  it("writes the manifest to .moarch-web.yaml and reads it back", () => {
    const root = emptyFolder();

    writeManifest(root, MANIFEST);

    expect(readFileSync(join(root, MANIFEST_FILE), "utf8")).toBe(serializeManifest(MANIFEST));
    expect(readManifest(root).name).toBe("shop");
  });

  it("names the file when its contents are broken", () => {
    const root = emptyFolder();
    writeFileSync(join(root, MANIFEST_FILE), "framework: remix\n");

    expect(() => readManifest(root)).toThrow(/\.moarch-web\.yaml/);
  });
});

describe("the version that wrote it", () => {
  it.each([
    ["0.2.0", true],
    ["0.1.1", true],
    ["0.1.0", false],
    ["0.0.9", false],
  ])("a manifest written by %s is newer than 0.1.0: %s", (written, isNewer) => {
    expect(isWrittenByNewerVersion({ ...MANIFEST, generatedWith: written }, "0.1.0")).toBe(isNewer);
  });
});
