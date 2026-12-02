// Reads a project's `openapi.json` for `create feature`: which operations a
// feature has, the names hey-api gives their functions, which GET a page can
// list, and an example answer for the mock API.
//
// The API description is untrusted: it can come from any third-party API.
// Nothing here turns its text into code. The templates receive it only
// through `stringLiteral` (render.ts), and every function name derived from
// it is checked to be a plain identifier before a template sees it.

import { readFileSync } from "node:fs";
import { join } from "node:path";

import { isRecord } from "./json-values.ts";

/** The file `create feature` reads, at the project's root. */
export const OPENAPI_FILE = "openapi.json";

/** Raised when the API description is missing or is not one; the message says what to run. */
export class OpenApiError extends Error {
  override readonly name = "OpenApiError";
}

type JsonObject = Readonly<Record<string, unknown>>;

/** A parsed OpenAPI 3 document, kept as plain JSON. */
export interface OpenApiDocument {
  readonly paths: JsonObject;
  readonly root: JsonObject;
}

/** The HTTP methods an OpenAPI path item can hold, in the order hey-api reads them. */
const METHODS = ["get", "put", "post", "delete", "options", "head", "patch", "trace"] as const;

/** An HTTP method, lowercase as OpenAPI writes it. */
export type OperationMethod = (typeof METHODS)[number];

/** One operation of the API, as the feature's code needs it. */
export interface ApiOperation {
  readonly method: OperationMethod;
  /** The path as the API description writes it, `/api/v1/orders/{order_id}`. */
  readonly path: string;
  /** The function hey-api generates for it, `listOrdersApiV1OrdersGet`. */
  readonly functionName: string;
  /** The operation's summary, if any: untrusted text. */
  readonly summary: string | undefined;
  readonly raw: JsonObject;
}

/** An operation left out, with the reason `create feature` prints. */
export interface SkippedOperation {
  readonly method: OperationMethod;
  readonly path: string;
  readonly reason: string;
}

/** The document in [text], or an `OpenApiError` saying what is wrong with it. */
export function parseOpenApi(text: string): OpenApiDocument {
  let root: unknown;
  try {
    root = JSON.parse(text);
  } catch {
    throw new OpenApiError("openapi.json is not valid JSON.");
  }
  if (!isRecord(root)) {
    throw new OpenApiError("openapi.json does not hold an API description.");
  }
  const version = root["openapi"];
  if (typeof version !== "string" || !version.startsWith("3.")) {
    throw new OpenApiError("openapi.json is not an OpenAPI 3 description.");
  }
  const paths = root["paths"];
  if (!isRecord(paths)) {
    throw new OpenApiError("openapi.json has no paths.");
  }
  return { paths, root };
}

/** The project's API description, or an `OpenApiError` that says to run `pnpm api:pull`. */
export function readOpenApi(projectRoot: string): OpenApiDocument {
  let text: string;
  try {
    text = readFileSync(join(projectRoot, OPENAPI_FILE), "utf8");
  } catch {
    throw new OpenApiError(
      `There is no ${OPENAPI_FILE}. Run \`pnpm api:pull\` with the API running to fetch it.`,
    );
  }
  try {
    return parseOpenApi(text);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new OpenApiError(
      `${reason} Run \`pnpm api:pull\` with the API running to fetch it again.`,
    );
  }
}

// --- hey-api's names -------------------------------------------------------
//
// A port of hey-api 0.99's `toCase(…, "camelCase")` and the sanitising it
// applies to an operation ID (@hey-api/shared, src/utils/naming), so the names
// here are the names in the generated client. tests/openapi.test.ts holds
// names hey-api itself produced.

const UPPERCASE = /[\p{Lu}]/u;
const LOWERCASE = /[\p{Ll}]/u;
const SEPARATORS = /[_.$+:\- `\\[\](){}\\/]+/;
const LEADING_SEPARATORS = new RegExp(`^${SEPARATORS.source}`);
const SEPARATORS_THEN_IDENTIFIER = new RegExp(`${SEPARATORS.source}([\\p{Alpha}\\p{N}_]|$)`, "gu");
const NUMBERS_THEN_IDENTIFIER = /\d+([\p{Alpha}\p{N}_]|$)/gu;

/** Splits camelCase words with hyphens, as hey-api's `preserveCase` does for camelCase. */
function separateWords(input: string): string {
  let value = input;
  let isLastLower = false;
  let isLastUpper = false;
  let isLastLastUpper = false;
  for (let index = 0; index < value.length; index += 1) {
    const character = value.charAt(index);
    const isLastLastPreserved = index > 2 ? value.charAt(index - 3) === "-" : true;
    let nextIndex = index + 1;
    let next = value.charAt(nextIndex);
    while (next !== "" && SEPARATORS.test(next)) {
      nextIndex += 1;
      next = value.charAt(nextIndex);
    }
    const hasSeparatorBeforeNext = nextIndex !== index + 1;
    const startsWord =
      UPPERCASE.test(character) &&
      (isLastLower ||
        (next !== "" && !hasSeparatorBeforeNext && next !== "s" && LOWERCASE.test(next)));
    const endsAcronym =
      isLastUpper &&
      isLastLastUpper &&
      LOWERCASE.test(character) &&
      !isLastLastPreserved &&
      !(character === "s" && (next === "" || next.toLocaleLowerCase() !== next));
    if (startsWord) {
      value = `${value.slice(0, index)}-${value.slice(index)}`;
      index += 1;
      isLastLastUpper = isLastUpper;
      isLastLower = false;
      isLastUpper = true;
    } else if (endsAcronym) {
      value = `${value.slice(0, index - 1)}-${value.slice(index - 1)}`;
      isLastLastUpper = isLastUpper;
      isLastLower = true;
      isLastUpper = false;
    } else {
      isLastLastUpper = isLastUpper;
      isLastLower =
        character.toLocaleLowerCase() === character && character.toLocaleUpperCase() !== character;
      isLastUpper =
        character.toLocaleUpperCase() === character && character.toLocaleLowerCase() !== character;
    }
  }
  return value;
}

/** [value] in camelCase, exactly as hey-api writes it. */
function camelCase(value: string): string {
  let result = value.trim();
  if (result.length === 0) {
    return result;
  }
  if (result.length === 1) {
    return SEPARATORS.test(result) ? "" : result.toLocaleLowerCase();
  }
  if (result !== result.toLocaleLowerCase()) {
    result = separateWords(result);
  }
  result = result.replace(LEADING_SEPARATORS, "").toLocaleLowerCase();
  result = result.replaceAll(
    NUMBERS_THEN_IDENTIFIER,
    (match: string, _identifier: string, offset: number) =>
      ["_", "-", "."].includes(result.charAt(offset + match.length))
        ? match
        : match.toLocaleUpperCase(),
  );
  return result.replaceAll(SEPARATORS_THEN_IDENTIFIER, (_match: string, identifier: string) =>
    identifier.toLocaleUpperCase(),
  );
}

/** An operation ID with what cannot be in an identifier turned into separators. */
function sanitizeOperationId(operationId: string): string {
  return operationId
    .replace(/^[^\p{ID_Start}]+/u, "")
    .replace(/[^$‌‍\p{ID_Continue}]/gu, "-")
    .replace(/[$+]/g, "-");
}

/**
 * The function hey-api generates for an operation: from its operation ID when
 * it has one, otherwise from its method and path (`getApiV1OrdersByOrderId`).
 */
export function heyApiFunctionName(
  operationId: string | undefined,
  method: OperationMethod,
  path: string,
): string {
  const name =
    operationId !== undefined && operationId !== ""
      ? camelCase(sanitizeOperationId(operationId))
      : camelCase(`${method}-${path.replace(/{(.*?)}/g, "by-$1").replace(/[/:+]/g, "-")}`);
  // hey-api never names a function after a keyword or a global it might
  // shadow: it adds an underscore (`history` → `history_`, `delete` → `delete_`).
  return NAMES_HEY_API_RESERVES.has(name) ? `${name}_` : name;
}

// hey-api 0.99's reserved runtime names (`keywords` in its ts-dsl: browser,
// JavaScript and Node globals, JavaScript and TypeScript keywords). Only the
// lowercase-first ones matter, as a function name is camelCase, but the list is
// kept whole so it can be compared with hey-api's when the version moves.
const NAMES_HEY_API_RESERVES: ReadonlySet<string> = new Set(
  [
    // browser globals
    "AbortController AbortSignal Blob CustomEvent document Event EventTarget fetch File FileList",
    "FileReader FormData Headers history location navigator Request Response TextDecoder",
    "TextEncoder URL URLSearchParams window",
    // JavaScript globals
    "Array ArrayBuffer atob BigInt Boolean btoa clearInterval clearTimeout console crypto DataView",
    "Date Error Function globalThis Infinity Intl JSON Map Math NaN Number Object performance",
    "Promise Proxy queueMicrotask Reflect RegExp Set setInterval setTimeout String",
    "structuredClone Symbol WeakMap WeakSet",
    // JavaScript keywords
    "arguments async await break case catch class const continue debugger default delete do",
    "else enum eval export extends false finally for from function if implements import in",
    "instanceof interface let new null package private protected public return static super",
    "switch this throw true try typeof var void while with yield",
    // Node globals
    "__dirname __filename Buffer exports global module process require",
    // TypeScript keywords
    "any as bigint boolean namespace never null number string symbol type undefined unknown void",
  ]
    .join(" ")
    .split(" "),
);

const IDENTIFIER = /^[\p{ID_Start}$_][\p{ID_Continue}$‌‍]*$/u;

/** Whether [name] can be a TypeScript function's name. */
function isValidIdentifier(name: string): boolean {
  return IDENTIFIER.test(name);
}

// --- operations ------------------------------------------------------------

/** A tag as a feature name: lowercase, spaces read as hyphens (`Order Items` → `order-items`). */
function tagAsFeatureName(tag: string): string {
  return tag.trim().toLowerCase().replace(/\s+/g, "-");
}

function tagsOf(operation: JsonObject): string[] {
  const tags = operation["tags"];
  return Array.isArray(tags) ? tags.filter((tag): tag is string => typeof tag === "string") : [];
}

function stringField(object: JsonObject, field: string): string | undefined {
  const value = object[field];
  return typeof value === "string" ? value : undefined;
}

/** Every operation in [document], in document order. */
function allOperations(
  document: OpenApiDocument,
): { method: OperationMethod; path: string; raw: JsonObject }[] {
  const operations: { method: OperationMethod; path: string; raw: JsonObject }[] = [];
  for (const [path, pathItem] of Object.entries(document.paths)) {
    if (!isRecord(pathItem)) {
      continue;
    }
    for (const method of METHODS) {
      const raw = pathItem[method];
      if (isRecord(raw)) {
        operations.push({ method, path, raw });
      }
    }
  }
  return operations;
}

/**
 * The operations tagged [featureName] (case ignored, spaces as hyphens), and
 * those left out because hey-api's name for them is not a usable identifier.
 */
export function operationsTagged(
  document: OpenApiDocument,
  featureName: string,
): { operations: ApiOperation[]; skipped: SkippedOperation[] } {
  const operations: ApiOperation[] = [];
  const skipped: SkippedOperation[] = [];
  for (const { method, path, raw } of allOperations(document)) {
    if (!tagsOf(raw).some((tag) => tagAsFeatureName(tag) === featureName)) {
      continue;
    }
    // The browser reaches the API only through this app's `/api/…` (ADR 0006).
    if (!path.startsWith("/api/")) {
      skipped.push({
        method,
        path,
        reason: "it is outside /api/, which is all the browser can reach through this app",
      });
      continue;
    }
    const functionName = heyApiFunctionName(stringField(raw, "operationId"), method, path);
    if (!isValidIdentifier(functionName)) {
      skipped.push({
        method,
        path,
        reason: `its function name ${JSON.stringify(functionName)} is not a valid identifier`,
      });
      continue;
    }
    operations.push({ method, path, functionName, summary: stringField(raw, "summary"), raw });
  }
  return { operations, skipped };
}

// --- schemas ---------------------------------------------------------------

// A reference chain deeper than this is a loop, or not worth following.
const MAX_REFERENCE_DEPTH = 20;

/** [schema] with a local `$ref` followed; anything else as it is. */
function resolveSchema(
  document: OpenApiDocument,
  schema: unknown,
  depth = 0,
): JsonObject | undefined {
  if (!isRecord(schema) || depth > MAX_REFERENCE_DEPTH) {
    return undefined;
  }
  const reference = schema["$ref"];
  if (typeof reference !== "string") {
    return schema;
  }
  if (!reference.startsWith("#/")) {
    return undefined;
  }
  let target: unknown = document.root;
  for (const segment of reference.slice(2).split("/")) {
    const key = segment.replaceAll("~1", "/").replaceAll("~0", "~");
    target = isRecord(target) ? target[key] : undefined;
  }
  return resolveSchema(document, target, depth + 1);
}

function schemaType(schema: JsonObject): string | undefined {
  const type = schema["type"];
  if (typeof type === "string") {
    return type;
  }
  // OpenAPI 3.1 writes a nullable type as ["string", "null"].
  return Array.isArray(type)
    ? type.find((entry): entry is string => typeof entry === "string" && entry !== "null")
    : undefined;
}

function propertiesOf(schema: JsonObject): [string, unknown][] {
  const properties = schema["properties"];
  return isRecord(properties) ? Object.entries(properties) : [];
}

function requiredOf(schema: JsonObject): ReadonlySet<string> {
  const required = schema["required"];
  return new Set(
    Array.isArray(required)
      ? required.filter((name): name is string => typeof name === "string")
      : [],
  );
}

const SCALAR_TYPES: ReadonlySet<string> = new Set(["string", "integer", "number", "boolean"]);

/** The page's list, and what the page shows of each item. */
export interface ListableOperation {
  readonly operation: ApiOperation;
  /** Whether the answer is moarch-py's page (`{items, total, …}`) rather than a bare array. */
  readonly isPage: boolean;
  /** The answer's schema, references followed. */
  readonly responseSchema: JsonObject;
  /** The item's schema, references followed. */
  readonly itemSchema: JsonObject;
  /** The item's top-level scalar fields, in the schema's order: the table's columns. */
  readonly columns: readonly string[];
}

function successSchema(document: OpenApiDocument, operation: JsonObject): JsonObject | undefined {
  const responses = operation["responses"];
  const ok = isRecord(responses) ? responses["200"] : undefined;
  const content = isRecord(ok) ? ok["content"] : undefined;
  const json = isRecord(content) ? content["application/json"] : undefined;
  return isRecord(json) ? resolveSchema(document, json["schema"]) : undefined;
}

function needsParameters(document: OpenApiDocument, operation: ApiOperation): boolean {
  if (operation.path.includes("{")) {
    return true;
  }
  const parameters = operation.raw["parameters"];
  if (!Array.isArray(parameters)) {
    return false;
  }
  return parameters.some((parameter) => {
    const resolved = resolveSchema(document, parameter);
    return resolved?.["required"] === true;
  });
}

function listShape(
  document: OpenApiDocument,
  schema: JsonObject,
): { isPage: boolean; itemSchema: JsonObject } | undefined {
  if (schemaType(schema) === "array") {
    const itemSchema = resolveSchema(document, schema["items"]);
    return itemSchema === undefined ? undefined : { isPage: false, itemSchema };
  }
  const items = propertiesOf(schema).find(([name]) => name === "items")?.[1];
  const itemsSchema = resolveSchema(document, items);
  if (itemsSchema === undefined || schemaType(itemsSchema) !== "array") {
    return undefined;
  }
  const itemSchema = resolveSchema(document, itemsSchema["items"]);
  return itemSchema === undefined ? undefined : { isPage: true, itemSchema };
}

function scalarColumns(document: OpenApiDocument, itemSchema: JsonObject): string[] {
  return propertiesOf(itemSchema)
    .filter(([, property]) => {
      const resolved = resolveSchema(document, property);
      if (resolved === undefined) {
        return false;
      }
      const type = schemaType(resolved);
      return (type !== undefined && SCALAR_TYPES.has(type)) || Array.isArray(resolved["enum"]);
    })
    .map(([name]) => name);
}

/**
 * The first GET among [operations] a page can list: no path parameter, no
 * required query parameter, and a 200 answer that is an array or a page
 * (an object whose `items` is an array).
 */
export function findListable(
  document: OpenApiDocument,
  operations: readonly ApiOperation[],
): ListableOperation | undefined {
  for (const operation of operations) {
    if (operation.method !== "get" || needsParameters(document, operation)) {
      continue;
    }
    const responseSchema = successSchema(document, operation.raw);
    const shape = responseSchema === undefined ? undefined : listShape(document, responseSchema);
    if (responseSchema !== undefined && shape !== undefined) {
      return {
        operation,
        isPage: shape.isPage,
        responseSchema,
        itemSchema: shape.itemSchema,
        columns: scalarColumns(document, shape.itemSchema),
      };
    }
  }
  return undefined;
}

// The generated client checks each answer against the schema's formats, so a
// formatted string needs a value of that format, not just "example".
const FORMAT_EXAMPLES: Readonly<Record<string, string>> = {
  "date-time": "2026-01-01T00:00:00Z",
  date: "2026-01-01",
  time: "12:00:00",
  uuid: "00000000-0000-4000-8000-000000000000",
  email: "someone@example.com",
  uri: "https://example.com",
  url: "https://example.com",
};

// The most values one example answer may hold. A schema read from the API
// description can fan out without ever repeating a reference (each level
// needing four of the next), so a cap is the only bound that always holds.
const MAX_EXAMPLE_VALUES = 500;

/** What an example answer is still allowed to build, and the references it is inside. */
interface ExampleBudget {
  /** One object for the whole answer: every branch spends from the same count. */
  readonly spent: { values: number };
  /** The `$ref`s being filled in right now, so a schema inside itself ends in `null`. */
  readonly insideReferences: ReadonlySet<string>;
}

/** A value [schema] accepts, with only its required fields filled. */
function exampleValue(
  document: OpenApiDocument,
  schema: unknown,
  depth: number,
  budget: ExampleBudget,
): unknown {
  budget.spent.values += 1;
  if (budget.spent.values > MAX_EXAMPLE_VALUES) {
    return null;
  }
  const reference = isRecord(schema) ? schema["$ref"] : undefined;
  if (typeof reference === "string" && budget.insideReferences.has(reference)) {
    return null;
  }
  const inside: ExampleBudget =
    typeof reference === "string"
      ? { ...budget, insideReferences: new Set([...budget.insideReferences, reference]) }
      : budget;
  const resolved = resolveSchema(document, schema);
  if (resolved === undefined || depth > MAX_REFERENCE_DEPTH) {
    return null;
  }
  const choices = resolved["enum"];
  if (Array.isArray(choices) && choices.length > 0) {
    return choices[0];
  }
  const alternatives = resolved["anyOf"] ?? resolved["oneOf"];
  if (Array.isArray(alternatives) && alternatives.length > 0) {
    return exampleValue(document, alternatives[0], depth + 1, inside);
  }
  switch (schemaType(resolved)) {
    case "string":
      return FORMAT_EXAMPLES[stringField(resolved, "format") ?? ""] ?? "example";
    case "integer":
    case "number":
      return 1;
    case "boolean":
      return true;
    case "array":
      return [];
    case "object":
    case undefined: {
      const required = requiredOf(resolved);
      const example: Record<string, unknown> = {};
      for (const [name, property] of propertiesOf(resolved)) {
        if (required.has(name)) {
          example[name] = exampleValue(document, property, depth + 1, inside);
        }
      }
      return example;
    }
    default:
      return null;
  }
}

/**
 * The mock API's answer for [listable]: one example item built from the
 * schema's required fields, inside a page with `total: 1` when it is one.
 */
export function exampleFor(document: OpenApiDocument, listable: ListableOperation): unknown {
  const budget: ExampleBudget = { spent: { values: 0 }, insideReferences: new Set() };
  const item = exampleValue(document, listable.itemSchema, 0, budget);
  if (!listable.isPage) {
    return [item];
  }
  const page = exampleValue(document, listable.responseSchema, 0, budget);
  return { ...(isRecord(page) ? page : {}), items: [item], total: 1 };
}
