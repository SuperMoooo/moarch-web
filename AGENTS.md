# AGENTS.md

Guidance for coding agents (Claude Code, Codex, Cursor, Copilot, Gemini CLI)
working in this repository. `CLAUDE.md` imports this file; step-by-step
procedures for the common changes are in `.agents/skills/` (see
[Skills](#skills)).

## What this is

`moarch-web` (npm) is a TypeScript CLI that scaffolds **React web apps** on
Tailwind and TypeScript, in one of three **frameworks**: light (Vite + TanStack
Router), medium (TanStack Start) or heavy (Next.js). It is the web sibling of
the Flutter CLI `moarch` and the FastAPI CLI `moarch-py`, and **keeps their
command grammar**: `init`, `create <thing>`, `update [name|group]`,
`doctor [--fix]`, with `--all`, `--dry-run`, `--list`, `--diff`,
`// moarch:<anchor>` comments and a `.moarch-web.yaml` manifest. Before naming
a command or flag, check the siblings' READMEs and reuse their word. A business
area is a **feature** (`create feature`), as in the Flutter moarch.

The words are in `GLOSSARY.md`; the decisions behind the shape in `docs/adr/`.

Every file the CLI generates is an **Eta template** in `templates/`. Editing a
template changes what other people's projects get, so treat template text as
production code.

## Commands

```bash
pnpm install
pnpm test                 # fast suite: every framework and option combination, no network
pnpm test:scaffold        # generates real projects and runs their commands (slow, needs network)
pnpm check                # typecheck, lint, format check, fast suite: "done"
pnpm build                # dist/cli.mjs
node src/main.ts <args>   # run this checkout's CLI (Node 24 strips the types)
```

Use pnpm 11 (`packageManager` pins it; `corepack pnpm` works without a global
install).

## Architecture

`cli.ts` (commander) → `commands/` (disk, processes, output) → `scaffold.ts`
(pure: options → `FilePlan`) → `render.ts` (Eta) + `catalog.ts`.

- **Generation is pure.** `scaffold.ts` returns a `FilePlan` (path → content)
  and never touches the disk or runs a process. That is what makes `--dry-run`
  exact and lets the fast suite render every combination in seconds. Side
  effects live only in `src/commands/`.
- **Plan, check, then write.** `FilePlan` is checked for conflicts before the
  first write (an identical file is fine, a `.gitignore` is appended to, a
  `README.md` is kept), and a write that fails partway removes every file the
  run wrote.
- **The catalog is the registry.** `catalog.ts` lists every file `init` writes
  (slug, path, template, group, `when`, the packages it needs). **A new
  generated file is a template plus a catalog entry**; miss the entry and it is
  never written, and `update` can never refresh it.
- **Anchors.** `file-plan.ts` inserts above a `// moarch:<name>` line with its
  indentation, idempotently; a missing anchor raises `AnchorNotFoundError`
  carrying the line to restore.
- **Versions are reviewed, not resolved.** `package-versions.ts` holds a
  `^major` range per package, plus exact pins for Prettier, its Tailwind
  plugin, pnpm and Node. `version-floors.ts` holds the known-vulnerability
  floors `doctor` checks.
- **The API description is untrusted.** `openapi.ts` reads it; any text from it
  enters generated code only through `render.ts`'s `stringLiteral` helper.
- **The manifest** (`manifest.ts`, `.moarch-web.yaml`) records each generated
  file's hash after Prettier formats it, so `update` can tell untouched files
  from edited ones. Hashes and features are sorted, one per line, so two
  branches merge cleanly.
- **`update` and `doctor` decide purely, then act.** `refresh.ts` classifies
  each file; `doctor.ts` reads the project and returns findings. Formatting,
  writing and running pnpm live in `src/commands/`.
- **Processes** run through `processes.ts` (cross-spawn, argument arrays,
  never a command string), because `pnpm.cmd` on Windows otherwise needs a
  shell.

## Rules for templates

- Generated code must pass, in the generated project, `pnpm check` and
  `pnpm build` (and `pnpm e2e` with that option). The scaffold suite checks
  exactly that; the fast suite checks every combination renders and passes
  `prettier --check`.
- Eta's auto-escaping is off and a missing variable fails the render.
- Text from the API description goes through `it.literal(...)` (JSON string
  escaping), never straight into code or a comment.
- Generated code follows the rules it teaches: no `any`, a return type on every
  function, direction-neutral Tailwind classes, features never importing each
  other.
- Generated code keeps comments near zero (`templates/ai/AGENTS.md.eta`): one
  line, only for a workaround for an outside bug, a platform quirk, a regex's
  format, a comment a lint rule needs, or a `// moarch:` anchor; a design
  explanation goes in the generated `docs/`. A one-line doc comment on every
  exported function and component.

## Code you can read

Names that say what a thing is, one job per function, early returns, comments
for the why, and a doc comment on every exported function and class. Follow
`make-readable` for a cleanup pass.

## Done when

```bash
pnpm check
```

passes, and for a template change, `pnpm test:scaffold` too (or the
`try-scaffold` skill).

## Release conventions

- Commits: Conventional Commits 1.0, lower-case types, the command or module
  as scope (`fix(create-feature): …`).
- Branches: `feat/<slug>`, `fix/<slug>`; a feature-factory feature uses
  `feature/<slug>`, its folder name in `docs/shield/`.
- Version: SemVer in `package.json`, bumped in each pull request (feat →
  minor, fix → patch; while the major version is 0, a breaking change →
  minor).
- Changelog: `CHANGELOG.md`, newest first, a `## <version> — <dd/mm/yyyy>`
  heading (`— unreleased` until tagged), entries written for the people who
  use the CLI.
- Release: the maintainer pushes the tag `v<version>` on a commit whose
  `package.json` says that version. `.github/workflows/release.yml` checks it,
  runs `.github/workflows/package.yml` (packs, checks the file list with
  `scripts/package-check.ts` and smoke-tests the tarball on Ubuntu and
  Windows; every push and pull request runs it too), then stages that tarball
  on npm through trusted publishing; it goes live when the maintainer approves
  it on npmjs.com (Staged Packages).

## After every change, tell the user

1. **What changed:** the files, and what each change does.
2. **What happens now** when it runs: the path through the code, step by step.
3. **Concepts used:** any TypeScript or library idea the change relies on, one
   sentence and a link to its official docs.
4. **How to see it:** the command to run to watch it work.

## Skills

| Skill                                                    | For                                                         |
| -------------------------------------------------------- | ----------------------------------------------------------- |
| [`add-template`](.agents/skills/add-template/SKILL.md)   | A new generated file or checklist option                    |
| [`try-scaffold`](.agents/skills/try-scaffold/SKILL.md)   | Generate real projects and check they pass their own checks |
| [`make-readable`](.agents/skills/make-readable/SKILL.md) | Clearer names, smaller functions, comments that explain why |
| [`explain`](.agents/skills/explain/SKILL.md)             | Teach how this CLI works, step by step, with links          |

Claude Code reads `.claude/skills/`, whose files point here.
