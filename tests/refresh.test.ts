import { describe, expect, it } from "vitest";

import { hashContent } from "../src/manifest.ts";
import { classifyFiles, type GeneratedFile } from "../src/refresh.ts";

const OLD = "old template\n";
const NEW = "new template\n";
const EDITED = "the owner's version\n";

function file(overrides: Partial<GeneratedFile>): GeneratedFile {
  return { slug: "styles", path: "src/styles.css", group: "ui", rendered: NEW, ...overrides };
}

function kindOf(
  generated: GeneratedFile,
  onDisk: string | undefined,
  recorded: string | undefined,
): string {
  const hashes = recorded === undefined ? {} : { [generated.path]: hashContent(recorded) };
  const [classified] = classifyFiles([generated], hashes, () => onDisk);
  return classified?.kind ?? "none";
}

describe("what update makes of each generated file", () => {
  it("refreshes an untouched file whose template changed", () => {
    expect(kindOf(file({}), OLD, OLD)).toBe("refresh");
  });

  it("calls an untouched file with an unchanged template up to date", () => {
    expect(kindOf(file({ rendered: OLD }), OLD, OLD)).toBe("up-to-date");
  });

  it("needs review when the owner edited a file whose template also changed", () => {
    expect(kindOf(file({}), EDITED, OLD)).toBe("needs-review");
  });

  it("leaves an edited file alone when its template is unchanged", () => {
    expect(kindOf(file({ rendered: OLD }), EDITED, OLD)).toBe("edited");
  });

  it("counts an edit that matches the new template as up to date", () => {
    expect(kindOf(file({}), NEW, OLD)).toBe("up-to-date");
  });

  it("lists a file new in this version", () => {
    expect(kindOf(file({}), undefined, undefined)).toBe("new");
  });

  it("calls a new file whose path is taken by other content a conflict", () => {
    expect(kindOf(file({}), EDITED, undefined)).toBe("new-conflict");
  });

  it("lists a file the owner deleted", () => {
    expect(kindOf(file({}), undefined, OLD)).toBe("deleted");
  });

  it("ignores line endings when telling untouched from edited", () => {
    expect(kindOf(file({ rendered: OLD }), OLD.replace("\n", "\r\n"), OLD)).toBe("up-to-date");
  });

  it("lists a recorded file no longer generated", () => {
    const classified = classifyFiles([], { "src/gone.ts": hashContent(OLD) }, () => OLD);

    expect(classified).toEqual([
      { kind: "no-longer-generated", path: "src/gone.ts", slug: undefined, group: undefined },
    ]);
  });
});
