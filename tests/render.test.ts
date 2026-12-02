import ts from "typescript";
import { describe, expect, it } from "vitest";

import { renderString, stringLiteral } from "../src/render.ts";

describe("rendering", () => {
  it("writes values as they are, with no HTML escaping", () => {
    expect(renderString("a <%= it.text %> b", { text: "<div>&</div>" })).toBe("a <div>&</div> b");
  });

  it("fails on a variable the context does not have", () => {
    expect(() => renderString("<%= it.mispelt %>", { misspelt: "x" })).toThrow(/mispelt/);
  });

  it("fails on a missing nested value", () => {
    expect(() => renderString("<%= it.project.nme %>", { project: { name: "x" } })).toThrow(/nme/);
  });

  it("drops the line of a control tag that ends with -%>", () => {
    const template = "first\n<% if (it.on) { -%>\nmiddle\n<% } -%>\nlast\n";
    expect(renderString(template, { on: true })).toBe("first\nmiddle\nlast\n");
    expect(renderString(template, { on: false })).toBe("first\nlast\n");
  });
});

describe("stringLiteral", () => {
  const hostile =
    "tag */ `${process.exit()}` \"quoted\" 'single'\nnext line \\ \u2028 \u2029 </script>";

  it("turns any text into one TypeScript string literal holding exactly that text", () => {
    const source = `export const value = ${stringLiteral(hostile)};\n`;
    const file = ts.createSourceFile("probe.ts", source, ts.ScriptTarget.Latest, true);
    const statement = file.statements[0];

    expect(file.statements).toHaveLength(1);
    expect(statement !== undefined && ts.isVariableStatement(statement)).toBe(true);
    const initializer =
      statement !== undefined && ts.isVariableStatement(statement)
        ? statement.declarationList.declarations[0]?.initializer
        : undefined;
    expect(initializer !== undefined && ts.isStringLiteral(initializer)).toBe(true);
    expect(initializer !== undefined && ts.isStringLiteral(initializer) && initializer.text).toBe(
      hostile,
    );
  });

  it("is available to templates as it.literal", () => {
    expect(renderString("<%= it.literal(it.text) %>", { text: 'a"b' })).toBe('"a\\"b"');
  });
});
