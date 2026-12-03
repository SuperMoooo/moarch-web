# Package check

Initiative: [scaffold-hardening](../scaffold-hardening/plan.md), brief B3
Issue: none

## Problem

The maintainer (and, after B6, everyone who runs `npx moarch-web`) depends on
the npm tarball holding every file the CLI reads at run time. Today only
`release.yml` packs and smoke-tests the package, and only when a version tag
is pushed: a pull request that drops a template from the package, or lets a
stray file into it, passes CI and is found at release time, or by users. Pull
requests check the checkout, never the package npm would get. The workflows
themselves are never linted, so a broken workflow file is found only when it
runs, and `release.yml` runs only on a tag.

## Behaviour

1. Every push to `main` and every pull request runs the package check beside
   the existing `pnpm check` job (in parallel, not after it).
2. The package check is one reusable workflow, `.github/workflows/package.yml`
   (`on: workflow_call`), with two jobs:
   - **pack** (Ubuntu, Node from `.nvmrc`): checks out without persisting
     credentials, installs, builds, runs `node scripts/package-check.ts`,
     packs the tarball and uploads it as the artifact `package`, kept 7 days.
   - **smoke** (Ubuntu and Windows, Node from `.nvmrc`, after pack,
     `fail-fast: false`): checks out only `.nvmrc`, downloads the tarball,
     installs it with npm in an empty folder, checks that
     `moarch-web --version` prints the `version` of the installed
     `node_modules/moarch-web/package.json`, and runs
     `moarch-web init shop --framework <f> --dry-run` for `vite`, `start` and
     `next`.
3. `scripts/package-check.ts`, run from any folder, works in the repository
   root it finds from its own location. It reads the packed file list from
   `npm pack --dry-run --json` and the expected list from git: `dist/cli.mjs`,
   `package.json`, `README.md`, `CHANGELOG.md`, `LICENSE`, and every file
   `git ls-files -z templates` returns (so `templates/feature/` and
   `templates/ui-plain/` count, though `init --dry-run` never reaches them).
   - Equal sets: prints how many files the package holds and exits 0.
   - A file missing from the package, or a file in the package that is not
     expected: prints each one under "missing" or "unexpected", and exits 1.
   - `npm pack` or `git ls-files` exits non-zero, `npm pack` prints something
     that is not its JSON file list, or either list is empty: prints the
     reason and exits 1 (an empty template list is never a pass).
4. `release.yml`, on a `v*` tag: a first job checks that the tag matches
   `package.json` and runs `pnpm check`; then it calls the shared workflow;
   then its own publish job (still in `release.yml`, so the trusted
   publisher's workflow name still matches) stages the tarball the shared
   workflow uploaded, unchanged from today. `release.yml` keeps no pack or
   smoke steps of its own.
5. `ci.yml` has an actionlint job that lints every file in
   `.github/workflows/` (with the shellcheck its Docker image bundles), so a
   broken call into the shared workflow fails a pull request even though
   `release.yml` itself cannot run there.

## Acceptance criteria

- **AC1**: The script's core, given a packed list equal to the expected set,
  reports no problems; and the script, run after `pnpm build` on a clean
  checkout, exits 0 and prints the file count, both on Windows (the
  maintainer's machine, from a folder other than the repository root) and in
  CI's pack job on Ubuntu.
- **AC2**: Fast-suite tests show the script's core refuses, naming the missing
  paths, a packed list without: all of `templates/`; one framework's folder
  (`templates/vite/`); `templates/feature/`; `dist/cli.mjs`.
- **AC3**: Two fast-suite tests show the script's core refuses, naming the
  extra path: one with an untracked file under `templates/`, one with a second
  file in `dist/`.
- **AC4**: Fast-suite tests, with a fake process runner (no real pack), show
  the script exits 1 with a reason when `npm pack` exits non-zero, when its
  output is not JSON, when it lists no files, and when `git ls-files` lists
  no templates; and importing the module runs nothing.
- **AC5**: On this feature's pull request, CI runs `package.yml`'s pack job
  and its smoke jobs on `ubuntu-latest` and `windows-latest`, in parallel with
  `pnpm check`; each smoke checks `--version` against the installed version
  and runs `init shop --dry-run` for `vite`, `start` and `next`; all pass.
- **AC6**: `release.yml` runs the tag and `pnpm check` job first, then calls
  `package.yml`, and its publish job, which `needs` the call, downloads the
  artifact `package`; it has no pack or smoke steps of its own. (Checked by
  reading and by actionlint; the first real run is B6's tag.)
- **AC7**: `ci.yml` runs actionlint from `docker://rhysd/actionlint` at a
  pinned `x.y.z` version, and it passes on every workflow file. The same
  actionlint version, run on a throwaway copy of the repository (a git
  repository with `.github/workflows/`) whose `release.yml` calls a workflow
  file that does not exist, reports an error; its output is kept in the
  feature's `evidence/`.
- **AC8**: AGENTS.md's Release conventions line names `package.yml` as the
  pack and smoke that every pull request and every release run; `package.json`
  stays `0.1.1`, and `CHANGELOG.md` is unchanged.

## Out of scope

- The release guard (tag form, commit on `main`, changelog date), the
  `concurrency` group and the integrity line: B4.
- Pinning actions to SHAs, Dependabot, dropping `cache: pnpm` from pack: B5.
- Publishing anything, or a registry install check: B6.
- Smoke on a Node other than 24 (Later, from Stark's B2 grilling).
- actionlint in the local `pnpm check`: it runs in CI only.
- A `pnpm` script for the package check; CI calls the script with `node`.

## Shape

- New `scripts/package-check.ts`: a pure, exported function that compares
  the packed list with the expected list and returns the missing and
  unexpected paths; an exported function that takes a `ProcessRunner` (from
  `src/processes.ts`, as `scripts/upstream-watch.ts` does, so `npm.cmd` runs
  on Windows) and returns the problems or the reason a listing failed; and an
  entry that runs only when the file is executed directly (the same
  `process.argv[1]` guard as `upstream-watch.ts`), with `spawnRunner`, and
  sets the exit code. It runs with `node` (type stripping).
- New `tests/package-check.test.ts` in the fast suite (no network, no real
  pack).
- New `.github/workflows/package.yml` (`workflow_call`): pack and smoke,
  moved from `release.yml`, keeping `persist-credentials: false`.
- `.github/workflows/ci.yml`: a job calling `package.yml`; an actionlint job.
- `.github/workflows/release.yml`: verify job, call to `package.yml`, publish.
- Fixes to existing workflows only where actionlint reports a problem.
- `AGENTS.md`: the Release conventions line.

Runs on: the script's core and the fast suite on Node 24 on Ubuntu and
Windows; the script's entry on Windows (by hand) and on Ubuntu (the pack job);
the smoke on Ubuntu and Windows, Node 24.

## Decisions

- Extra files in the package fail the check, like missing ones: the package
  must equal the expected set, so a stray local file or an old build output
  never reaches npm. (User, 2026-12-03.)
- actionlint comes from its official Docker image at a pinned version, CI only.
  (User, 2026-12-03.)
- The package check runs in parallel with `pnpm check`, for faster feedback on
  a pull request. (User, 2026-12-03.)
- The smoke compares `--version` with the installed package's own version, so
  the same workflow works on a pull request (no tag) and on a release, where
  the first job has already matched the tag to `package.json`.
- The artifact is kept 7 days: a release needs it only within its own run,
  and a pull request's copy is only for looking at.
- The pack job keeps `cache: pnpm` and the actions keep their tags until B5.
- No version bump (initiative decision for B3–B6) and no changelog entry: the
  changelog is written for the people who use the CLI, and nothing they run
  changes.

## Risk

Ultron: no (the plan's call for B3). It adds no input path: who can stage a
version and what a tag can reach are B4's attack. Named risks, accepted:

- `release.yml`'s new shape (the call, `needs`, the artifact handoff across
  the `workflow_call` boundary) is proved only by reading and actionlint until
  B6's tag runs it.
- The smoke installs the tarball without a lockfile, so every pull request
  resolves the newest versions inside the `^` ranges: an upstream release or
  a registry outage can turn an unrelated pull request red. That is also what
  users get, so it is kept.
- Until B5, the pack job's `cache: pnpm` now runs on every push to `main`,
  and a release restores that cache.

## Tasks

1. `scripts/package-check.ts`: the comparison, the listing with an injected
   runner, the guarded entry, and fast-suite tests (covers AC1, AC2, AC3, AC4)
2. `.github/workflows/package.yml`: pack job running the script, smoke matrix
   with the three frameworks and the version check (covers AC5)
3. `ci.yml` calls `package.yml` in parallel with `check` (covers AC5)
4. `release.yml` calls `package.yml` between its verify and publish jobs
   (covers AC6)
5. actionlint job in `ci.yml`, fixes to what it reports, and the
   broken-`uses:` proof (covers AC7)
6. The AGENTS.md line, and a check that the version and changelog are
   untouched (covers AC8)
