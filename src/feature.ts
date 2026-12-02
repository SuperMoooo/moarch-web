// What `create feature` writes, decided purely: the feature's files rendered
// from templates/feature/, and the lines it adds at the project's anchors.
// The command (src/commands/create-feature.ts) reads the disk and writes.

import { AnchorFileMissingError, FilePlan, insertAtAnchor } from "./file-plan.ts";
import { recordedOptions, type Manifest } from "./manifest.ts";
import { featureNameForms, type FeatureNameForms } from "./naming.ts";
import {
  exampleFor,
  findListable,
  operationsTagged,
  type ApiOperation,
  type ListableOperation,
  type OpenApiDocument,
  type SkippedOperation,
} from "./openapi.ts";
import type { ProjectOptions } from "./options.ts";
import { renderTemplate } from "./render.ts";
import { templateContext } from "./scaffold.ts";

/** The files `create feature` adds lines to, with the anchor in each. */
export const FEATURE_ANCHORS = {
  navLinks: { path: "src/components/layout/nav-links.ts", anchor: "nav" },
  handlerImports: { path: "src/testing/handlers/index.ts", anchor: "handler-imports" },
  handlers: { path: "src/testing/handlers/index.ts", anchor: "handlers" },
} as const;

/** Everything `create feature` will do, before it does any of it. */
export interface FeaturePlan {
  readonly plan: FilePlan;
  /** The new files, project-relative. */
  readonly newFiles: readonly string[];
  /** The existing files it adds lines to. */
  readonly editedFiles: readonly string[];
  readonly operations: readonly ApiOperation[];
  readonly skipped: readonly SkippedOperation[];
  readonly listable: ListableOperation | undefined;
}

/** What planning needs: the project, the feature, its API, and the anchor files' text. */
export interface FeaturePlanInput {
  readonly manifest: Manifest;
  readonly name: string;
  readonly document: OpenApiDocument;
  /** Reads a project file, or undefined when it is missing; only the anchor files are read. */
  readonly readProjectFile: (relativePath: string) => string | undefined;
}

function pascalCase(identifier: string): string {
  return identifier.charAt(0).toUpperCase() + identifier.slice(1);
}

/**
 * What templates/feature/queries.ts.eta imports or declares besides the
 * operations: an operation with one of these names would be declared twice.
 */
const NAMES_IN_THE_HOOKS_FILE: readonly string[] = [
  "useMutation",
  "useQuery",
  "useQueryClient",
  "UseMutationResult",
  "UseQueryResult",
  "ApiError",
  "callSdk",
  "FEATURE_KEY",
  // The hooks' own rest parameter and local variable.
  "options",
  "queryClient",
];

/** The names the hooks file gives an operation: its function, its type and its hook. */
function operationNames(operation: ApiOperation): {
  functionName: string;
  typeName: string;
  hookName: string;
} {
  // A function hey-api renamed with a trailing underscore (`history_`) gives
  // its type and hook the plain name: `HistoryAnswer`, `useHistory`.
  const typeName = pascalCase(operation.functionName.replace(/_$/, ""));
  return {
    functionName: operation.functionName,
    typeName,
    hookName: operation.method === "get" ? `use${typeName}` : `use${typeName}Mutation`,
  };
}

/**
 * The operations whose names are all free, in order, and the ones left out
 * because a name is already taken (`list_orders` and `listOrders` are one
 * function in TypeScript, and `use_query` is react-query's own hook). Left in,
 * they would be imported or declared twice and the project would not compile.
 */
function withoutNameClashes(operations: readonly ApiOperation[]): {
  kept: ApiOperation[];
  skipped: SkippedOperation[];
} {
  const taken = new Set(NAMES_IN_THE_HOOKS_FILE);
  const kept: ApiOperation[] = [];
  const skipped: SkippedOperation[] = [];
  for (const operation of operations) {
    const { functionName, typeName, hookName } = operationNames(operation);
    const names = [functionName, hookName, `${typeName}Answer`];
    const clash = names.find((name) => taken.has(name));
    if (clash !== undefined) {
      skipped.push({
        method: operation.method,
        path: operation.path,
        reason: `the name ${clash} is already used by this feature's hooks file`,
      });
      continue;
    }
    names.forEach((name) => taken.add(name));
    kept.push(operation);
  }
  return { kept, skipped };
}

/** What the templates need of one operation: its function, and the hook that wraps it. */
function operationContext(operation: ApiOperation): Readonly<Record<string, unknown>> {
  return { ...operationNames(operation), isQuery: operation.method === "get" };
}

/** A JSON value as TypeScript source; the separators JSON allows but JavaScript once did not are escaped. */
function jsonSource(value: unknown): string {
  return JSON.stringify(value, null, 2)
    .replaceAll("\u2028", "\\u2028")
    .replaceAll("\u2029", "\\u2029");
}

/** The text the table shows for the example item's first column, which the page's test looks for. */
function exampleCellText(example: unknown, listable: ListableOperation): string | null {
  const items: unknown = Array.isArray(example)
    ? example
    : typeof example === "object" && example !== null && "items" in example
      ? example.items
      : undefined;
  const item: unknown = Array.isArray(items) ? items[0] : undefined;
  const column = listable.columns[0];
  if (column === undefined || typeof item !== "object" || item === null) {
    return null;
  }
  const value: unknown = (item as Record<string, unknown>)[column];
  const text =
    typeof value === "string" || typeof value === "number" || typeof value === "boolean"
      ? String(value)
      : "";
  return text === "" ? null : text;
}

function routeFilePath(options: ProjectOptions, kebab: string): string {
  return options.framework === "next"
    ? `src/app/${kebab}/page.tsx`
    : `src/routes/${kebab}/index.tsx`;
}

/** The text of an anchor file, or `AnchorFileMissingError` when the project no longer has it. */
function readAnchorFile(
  readProjectFile: (path: string) => string | undefined,
  path: string,
  anchor: string,
): string {
  const text = readProjectFile(path);
  if (text === undefined) {
    throw new AnchorFileMissingError(path, anchor);
  }
  return text;
}

function anchorEdits(
  forms: FeatureNameForms,
  readProjectFile: (path: string) => string | undefined,
): Map<string, string> {
  const edits = new Map<string, string>();
  const navLinks = FEATURE_ANCHORS.navLinks;
  edits.set(
    navLinks.path,
    insertAtAnchor(
      readAnchorFile(readProjectFile, navLinks.path, navLinks.anchor),
      navLinks.anchor,
      `{ to: "/${forms.kebab}", label: "${forms.title}" },`,
      navLinks.path,
    ),
  );
  const { handlerImports, handlers } = FEATURE_ANCHORS;
  const withImport = insertAtAnchor(
    readAnchorFile(readProjectFile, handlerImports.path, handlerImports.anchor),
    handlerImports.anchor,
    `import { ${forms.camel}Handlers } from "./${forms.kebab}";`,
    handlerImports.path,
  );
  edits.set(
    handlers.path,
    insertAtAnchor(withImport, handlers.anchor, `...${forms.camel}Handlers,`, handlers.path),
  );
  return edits;
}

/**
 * The files and anchor lines for feature [name]. Raises `AnchorNotFoundError`
 * when an anchor file has lost its anchor, and `AnchorFileMissingError` when
 * the file itself is gone. The name must already be checked.
 */
export function planFeature(input: FeaturePlanInput): FeaturePlan {
  const forms = featureNameForms(input.name);
  const options = recordedOptions(input.manifest);
  const tagged = operationsTagged(input.document, input.name);
  const { kept: operations, skipped: clashing } = withoutNameClashes(tagged.operations);
  const skipped = [...tagged.skipped, ...clashing];
  const listable = findListable(input.document, operations);
  const example = listable === undefined ? undefined : exampleFor(input.document, listable);
  const context = {
    ...templateContext(options),
    feature: forms,
    operations: operations.map(operationContext),
    hasQueries: operations.some((operation) => operation.method === "get"),
    hasMutations: operations.some((operation) => operation.method !== "get"),
    listable:
      listable === undefined
        ? null
        : {
            hookName: operationNames(listable.operation).hookName,
            isPage: listable.isPage,
            columns: listable.columns,
            path: listable.operation.path,
          },
    exampleSource: example === undefined ? "null" : jsonSource(example),
    exampleCell: listable === undefined ? null : exampleCellText(example, listable),
  };

  const plan = new FilePlan();
  const featureFolder = `src/features/${forms.kebab}`;
  const files: [string, string][] = [
    [
      routeFilePath(options, forms.kebab),
      options.framework === "next" ? "feature/next-page.tsx.eta" : "feature/route.tsx.eta",
    ],
    [`${featureFolder}/components/${forms.kebab}-page.tsx`, "feature/page.tsx.eta"],
    [`${featureFolder}/components/${forms.kebab}-page.test.tsx`, "feature/page.test.tsx.eta"],
    ...(operations.length > 0
      ? [
          [`${featureFolder}/api/${forms.kebab}-queries.ts`, "feature/queries.ts.eta"] as [
            string,
            string,
          ],
        ]
      : []),
    [`src/testing/handlers/${forms.kebab}.ts`, "feature/handlers.ts.eta"],
  ];
  for (const [path, template] of files) {
    plan.add(path, renderTemplate(template, context));
  }
  const edits = anchorEdits(forms, input.readProjectFile);
  for (const [path, content] of edits) {
    plan.edit(path, content);
  }
  return {
    plan,
    newFiles: files.map(([path]) => path),
    editedFiles: [...edits.keys()],
    operations,
    skipped,
    listable,
  };
}
