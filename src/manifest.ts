// `.moarch-web.yaml`: what moarch-web generated in a project, so `update`,
// `doctor` and `create feature` can tell what is theirs and what the owner
// changed.
//
// Each generated file's hash is taken after Prettier formats it, with line
// endings normalised, so neither formatting nor a Windows checkout makes a
// file look edited. Options, features and hashes are sorted, one per line,
// so two branches that each add a feature usually merge without a conflict.

import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { parse, stringify } from "yaml";

import { isRecord } from "./json-values.ts";
import { printable } from "./output.ts";
import { checkFeatureName, checkProjectName } from "./naming.ts";
import {
  isChecklistOptionId,
  isFramework,
  type ChecklistOptionId,
  type Framework,
  type ProjectOptions,
} from "./options.ts";
import { compareVersions } from "./version-floors.ts";

/** The project's answers as the manifest recorded them: what `init` was asked to generate. */
export function recordedOptions(manifest: Manifest): ProjectOptions {
  return {
    name: manifest.name,
    framework: manifest.framework,
    checklist: new Set(manifest.options),
  };
}

/** The manifest's file name, at the project's root. */
export const MANIFEST_FILE = ".moarch-web.yaml";

/** What a project's manifest records. */
export interface Manifest {
  readonly name: string;
  readonly framework: Framework;
  /** The ticked checklist options. */
  readonly options: readonly ChecklistOptionId[];
  /** The features `create feature` added, by name. */
  readonly features: readonly string[];
  /** The moarch-web version that last wrote the manifest. */
  readonly generatedWith: string;
  /** Each generated file's project-relative path, with the hash of the content moarch-web wrote. */
  readonly hashes: Readonly<Record<string, string>>;
}

/** Raised when the manifest is missing or cannot be trusted; the message says why. */
export class ManifestError extends Error {
  override readonly name = "ManifestError";

  // Messages quote the manifest, which comes with a cloned repository, so each
  // line is made printable; the line breaks of a YAML error's excerpt stay.
  constructor(message: string) {
    super(message.split("\n").map(printable).join("\n"));
  }
}

const SHA256_HEX = /^[0-9a-f]{64}$/;
const VERSION = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;

/** The hash recorded for [content]: SHA-256 of the text with `\r\n` read as `\n`. */
export function hashContent(content: string): string {
  return createHash("sha256").update(content.replaceAll("\r\n", "\n")).digest("hex");
}

function sorted(values: Iterable<string>): string[] {
  return [...values].sort((left, right) => (left < right ? -1 : left > right ? 1 : 0));
}

/** The manifest as the text written to `.moarch-web.yaml`. */
export function serializeManifest(manifest: Manifest): string {
  const hashes: Record<string, string> = {};
  for (const path of sorted(Object.keys(manifest.hashes))) {
    hashes[path] = manifest.hashes[path] ?? "";
  }
  const document = {
    name: manifest.name,
    framework: manifest.framework,
    options: sorted(manifest.options),
    features: sorted(manifest.features),
    generated_with: manifest.generatedWith,
    hashes,
  };
  const header =
    "# Written by moarch-web. `update` compares these hashes with the files on disk\n" +
    "# to tell untouched files from edited ones; do not edit it by hand.\n";
  return header + stringify(document, { lineWidth: 0 });
}

function stringList(value: unknown, field: string): string[] {
  if (value === undefined || value === null) {
    return [];
  }
  if (!Array.isArray(value) || !value.every((item) => typeof item === "string")) {
    throw new ManifestError(`\`${field}\` must be a list of names.`);
  }
  return value;
}

function requiredString(document: Record<string, unknown>, field: string): string {
  const value = document[field];
  if (typeof value !== "string" || value === "") {
    throw new ManifestError(`\`${field}\` is missing.`);
  }
  return value;
}

function parseOptions(value: unknown): ChecklistOptionId[] {
  const options = stringList(value, "options");
  const unknownOption = options.find((option) => !isChecklistOptionId(option));
  if (unknownOption !== undefined) {
    throw new ManifestError(
      `\`options\` lists "${unknownOption}", which moarch-web does not know.`,
    );
  }
  return sorted(options) as ChecklistOptionId[];
}

function parseFeatures(value: unknown): string[] {
  const features = stringList(value, "features");
  for (const feature of features) {
    if (checkFeatureName(feature) !== undefined) {
      throw new ManifestError(`\`features\` lists "${feature}", which is not a feature name.`);
    }
  }
  return sorted(features);
}

/** Whether [path] is project-relative and stays inside the project. */
function isProjectPath(path: string): boolean {
  return (
    path !== "" &&
    !path.startsWith("/") &&
    !path.includes("\\") &&
    !/^[A-Za-z]:/.test(path) &&
    path.split("/").every((segment) => segment !== "" && segment !== "." && segment !== "..")
  );
}

function parseHashes(value: unknown): Record<string, string> {
  if (value === undefined || value === null) {
    return {};
  }
  if (!isRecord(value)) {
    throw new ManifestError("`hashes` must map each file to its hash.");
  }
  const hashes: Record<string, string> = {};
  for (const [path, hash] of Object.entries(value)) {
    if (!isProjectPath(path)) {
      throw new ManifestError(
        `\`hashes\` names "${path}", which is not a path inside the project.`,
      );
    }
    if (typeof hash !== "string" || !SHA256_HEX.test(hash)) {
      throw new ManifestError(`\`hashes\` has no valid hash for ${path}.`);
    }
    hashes[path] = hash;
  }
  return hashes;
}

/** The manifest in [text], or a `ManifestError` saying what is wrong with it. */
export function parseManifest(text: string): Manifest {
  let document: unknown;
  try {
    document = parse(text);
  } catch (error) {
    throw new ManifestError(
      `It is not valid YAML: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
  if (!isRecord(document)) {
    throw new ManifestError("It does not hold a project's settings.");
  }
  const name = requiredString(document, "name");
  if (checkProjectName(name) !== undefined) {
    throw new ManifestError(`\`name\` is "${name}", which is not a project name.`);
  }
  const framework = requiredString(document, "framework");
  if (!isFramework(framework)) {
    throw new ManifestError(
      `\`framework\` is "${framework}"; moarch-web knows vite, start and next.`,
    );
  }
  const generatedWith = requiredString(document, "generated_with");
  if (!VERSION.test(generatedWith)) {
    throw new ManifestError(`\`generated_with\` is "${generatedWith}", which is not a version.`);
  }
  return {
    name,
    framework,
    options: parseOptions(document["options"]),
    features: parseFeatures(document["features"]),
    generatedWith,
    hashes: parseHashes(document["hashes"]),
  };
}

/**
 * The manifest of the project at [root]. Raises a `ManifestError` naming the
 * file when it is missing (not a moarch-web project) or cannot be trusted.
 */
export function readManifest(root: string): Manifest {
  let text: string;
  try {
    text = readFileSync(join(root, MANIFEST_FILE), "utf8");
  } catch {
    throw new ManifestError(
      `There is no ${MANIFEST_FILE} here, so this is not a moarch-web project (or not its root folder).`,
    );
  }
  try {
    return parseManifest(text);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new ManifestError(`${MANIFEST_FILE} cannot be read: ${reason}`);
  }
}

/** Writes [manifest] to the project at [root]. */
export function writeManifest(root: string, manifest: Manifest): void {
  writeFileSync(join(root, MANIFEST_FILE), serializeManifest(manifest));
}

/** Whether a moarch-web newer than [currentVersion] wrote [manifest]. */
export function isWrittenByNewerVersion(manifest: Manifest, currentVersion: string): boolean {
  return compareVersions(manifest.generatedWith, currentVersion) > 0;
}
