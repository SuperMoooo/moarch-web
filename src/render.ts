// Renders the Eta templates in `templates/`.
//
// Two settings matter for safety. Auto-escaping is off: the output is source
// code, not HTML, and HTML-escaping would corrupt it. And a template that reads
// a value the context does not have fails the render, instead of writing
// `undefined` into someone's project. Text that did not come from moarch-web
// (an API description's tags, operation IDs, summaries) reaches generated code
// only through `stringLiteral`.

import { fileURLToPath } from "node:url";

import { Eta } from "eta";

/** The folder holding every template, next to `src/` and `dist/` alike. */
export const TEMPLATES_DIRECTORY: string = fileURLToPath(new URL("../templates/", import.meta.url));

/** The values a template reads as `it.<name>`. */
export type TemplateContext = Readonly<Record<string, unknown>>;

const eta = new Eta({
  views: TEMPLATES_DIRECTORY,
  autoEscape: false,
  // No automatic trimming: a template ends a control line with `-%>` to drop
  // that line, and every other newline is written as it is.
  autoTrim: false,
  cache: true,
});

/**
 * [text] as one TypeScript string literal that holds exactly [text], whatever
 * it contains: quotes, backticks, `${`, `*\/`, newlines, backslashes.
 *
 * JSON's string syntax is a subset of TypeScript's, so `JSON.stringify` is the
 * escaping. U+2028 and U+2029 are escaped too, so no tool that still treats
 * them as line breaks can split the literal.
 */
export function stringLiteral(text: string): string {
  return JSON.stringify(text).replaceAll("\u2028", "\\u2028").replaceAll("\u2029", "\\u2029");
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const prototype: unknown = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

/** [context], wrapped so that reading a property it does not have throws. */
function strict<T extends object>(context: T, path: string): T {
  return new Proxy(context, {
    get(target: T, property: string | symbol, receiver: unknown): unknown {
      if (typeof property === "symbol" || property === "toJSON") {
        return Reflect.get(target, property, receiver);
      }
      if (!(property in target)) {
        throw new Error(`The template reads ${path}.${property}, which the context does not set.`);
      }
      const value: unknown = Reflect.get(target, property, receiver);
      return isPlainObject(value) ? strict(value, `${path}.${property}`) : value;
    },
  });
}

function withHelpers(context: TemplateContext): object {
  return strict({ ...context, literal: stringLiteral }, "it");
}

/** Renders `templates/<templateName>` (its full file name, `.eta` included). */
export function renderTemplate(templateName: string, context: TemplateContext): string {
  return eta.render(templateName, withHelpers(context));
}

/** Renders an inline template, for snippets and tests. */
export function renderString(template: string, context: TemplateContext): string {
  return eta.renderString(template, withHelpers(context));
}
