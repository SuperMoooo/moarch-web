---
name: make-readable
description: "Make code in the moarch-web CLI or its templates easier to read without changing what it does: names that say what a variable, function or class is, functions that do one thing, and comments that explain why wherever the logic is not obvious. Use when asked to clean up, clarify, rename, document or comment code, or when code is hard to follow."
---

# Make code readable

The goal is code that someone new can follow on the first read. Behaviour
does not change: the same command writes the same files, and every test that
passed before still passes.

## 0. Before touching anything

- Read the code **and its callers**: search for each name you might change.
- Run `pnpm check` once, so you know what "still passes" means.
- Keep a readability change apart from a behaviour change. Report any bug you
  find separately.
- A template has two readers: the person editing it here, and the person
  reading the generated file in their project. The generated output matters
  more. A changed template also changes what `update` offers every project,
  so make sure the change is worth that.

## 1. Names

A name says **what the thing is**, in the words of `GLOSSARY.md` (project,
framework, feature, catalog, anchor, manifest, forwarder). It does not say
how the thing is stored.

| Instead of                          | Write                                      | Why                                            |
| ----------------------------------- | ------------------------------------------ | ---------------------------------------------- |
| `data`, `info`, `obj`, `tmp`, `res` | `plan`, `manifest`, `operations`, `answer` | Says what it holds                             |
| `filesList`, `specMap`              | `generatedFiles`, `entriesBySlug`          | A plural for a collection; no type in the name |
| `flag`, `ok` (a boolean)            | `isInstalled`, `hasAnchor`                 | A boolean reads as a yes/no question           |
| `handle()`, `process()`             | `planFeature()`, `insertAtAnchor()`        | A verb for what it does                        |
| `getX()` that also writes           | `writeManifest()`                          | No hidden side effects                         |
| `cfg`, `opts`, `p`                  | `config`, `options`, `path`                | No abbreviations (`id`, `url`, `api` are fine) |
| `TemplateManager`, `utils.ts`       | `render.ts`, `catalog.ts`                  | Names the job                                  |

Use:

- `camelCase` for values and functions;
- `PascalCase` for types and classes;
- `UPPER_SNAKE` for module constants.

When you rename something a template reads (`it.has.e2e`), rename it in every
template too: search `templates/`.

## 2. Structure

- **One job per function.** Split any function you need "and" to describe.
- **Pure first.** `scaffold.ts`, `feature.ts`, `refresh.ts` and `doctor.ts`
  stay free of disk and processes. Side effects belong in `src/commands/`.
- **Return early** instead of nesting, and give a complex condition a name.
- **No magic values.** Use a named constant (`MANIFEST_FILE`,
  `PNPM_VERSION`).
- Every function declares its parameter and return types. No `any`.
- Delete commented-out code and unused imports.

## 3. Comments

Code says what. A comment says **why**, wherever a reader would stop:

- an order that matters ("hash after Prettier formats, or `update` sees an
  edit");
- a platform quirk (`pnpm.cmd` needs cross-spawn on Windows);
- a security rule (why a header is dropped);
- an Eta trick (`-%>`).

Every exported function, class and interface gets a one-line doc comment.
Never write a comment that repeats the code, or one that is no longer true.

## 4. Report

1. Renames, as `old → new`, with the reason where it is not obvious.
2. What you split, moved or commented, by `path:line`.
3. What you left alone on purpose, such as a name that templates or
   `.moarch-web.yaml` depend on.

## Done when

`pnpm check` passes. For a template change, also run `try-scaffold`.
