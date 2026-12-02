// The names a project or a feature is known by.
//
// One rule covers both: the name becomes a folder, a `package.json` name, a URL
// path and part of identifiers, on Windows as well as Linux, so it is kept to
// what every one of those accepts unchanged.

import { dependencyNames } from "./package-versions.ts";

/** The rule a project name must follow, as `init` states it. */
export const PROJECT_NAME_RULE =
  "A project name uses only lowercase letters, digits and single hyphens between them, " +
  "starts with a letter, and is at most 50 characters.";

/** The rule a feature name must follow, as `create feature` states it. */
export const FEATURE_NAME_RULE = PROJECT_NAME_RULE.replace("A project name", "A feature name");

const MAX_NAME_LENGTH = 50;

// A letter first, then letters and digits, with single hyphens only between
// them: rules out `--`, a hyphen at either end, and every path character.
const VALID_NAME = /^[a-z](?:-?[a-z0-9])*$/;

// Windows cannot create a file or folder with these names, whatever follows.
const WINDOWS_DEVICE_NAME = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/;

/**
 * Feature names the app already uses, each with why it cannot be one:
 * `/api/` and `/health/ready` are forwarded to the API, `/assets/` holds the
 * built files on light, and a feature's mock API handlers go in
 * `src/testing/handlers/<name>.ts`, where `index.ts` is the list of them all.
 */
const RESERVED_FEATURE_NAMES: ReadonlyMap<string, string> = new Map([
  ["api", "the app already uses /api/ for its own paths"],
  ["health", "the app already uses /health/ for its own paths"],
  ["assets", "the app already uses /assets/ for its own paths"],
  ["index", "its mock API handlers would be written over src/testing/handlers/index.ts"],
]);

function checkName(name: string, rule: string): string | undefined {
  if (name.length > MAX_NAME_LENGTH || !VALID_NAME.test(name)) {
    return `'${name}' is not a valid name. ${rule}`;
  }
  if (WINDOWS_DEVICE_NAME.test(name)) {
    return `'${name}' is a Windows device name, which Windows cannot use for a folder. ${rule}`;
  }
  return undefined;
}

/** Why [name] cannot name a project, or undefined when it can. */
export function checkProjectName(name: string): string | undefined {
  const problem = checkName(name, PROJECT_NAME_RULE);
  if (problem !== undefined) {
    return problem;
  }
  // npm refuses to install a package into a project of the same name.
  if (dependencyNames().has(name)) {
    return `'${name}' is a package the project depends on, so npm could not install it. ${PROJECT_NAME_RULE}`;
  }
  return undefined;
}

/** Why [name] cannot name a feature, or undefined when it can. */
export function checkFeatureName(name: string): string | undefined {
  const problem = checkName(name, FEATURE_NAME_RULE);
  if (problem !== undefined) {
    return problem;
  }
  const reservedBecause = RESERVED_FEATURE_NAMES.get(name);
  if (reservedBecause !== undefined) {
    return `'${name}' is reserved: ${reservedBecause}.`;
  }
  return undefined;
}

/** A valid feature name in each form its files need. */
export interface FeatureNameForms {
  /** `order-items`: the folder, the route path and file names. */
  readonly kebab: string;
  /** `orderItems`: a variable or function name. */
  readonly camel: string;
  /** `OrderItems`: a component or type name. */
  readonly pascal: string;
  /** `Order Items`: what people read, in the navigation and headings. */
  readonly title: string;
}

function capitalize(word: string): string {
  return word.charAt(0).toUpperCase() + word.slice(1);
}

/** Every form of a feature name that already passed `checkFeatureName`. */
export function featureNameForms(name: string): FeatureNameForms {
  const words = name.split("-");
  const pascal = words.map(capitalize).join("");
  return {
    kebab: name,
    camel: pascal.charAt(0).toLowerCase() + pascal.slice(1),
    pascal,
    title: words.map(capitalize).join(" "),
  };
}
