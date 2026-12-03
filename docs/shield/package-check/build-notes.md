# Package check: build notes

Branch: `feature/package-check` from `main`
Test command: `pnpm test` (inside `pnpm check`)
Analyzer command: `pnpm check` (typecheck, ESLint, Prettier, fast suite)

## Tasks

- [x] 1. The script: `scripts/package-check.ts` (`comparePackage`,
      `checkPackage` with an injected `ProcessRunner`, `formatResult`,
      `isEntryPoint`, guarded entry); `tests/package-check.test.ts`, 20 tests
      (complete package; missing `templates/`, `templates/vite/`,
      `templates/feature/`, `dist/cli.mjs`; unexpected file under `templates/`
      and in `dist/`; npm failing, printing non-JSON, JSON without `files`,
      listing nothing; git failing, tracking nothing; the report; the entry
      guard). Run for real on Windows from `C:\`: "The package holds the
      expected 136 files.", exit 0; with a stray `templates/vite/stray.local`:
      lists it under "unexpected", exit 1.
- [x] 2. `.github/workflows/package.yml` (`workflow_call`): pack (checkout
      without credentials, install, build, the script, `npm pack`, upload
      `package` for 7 days) and smoke (Ubuntu and Windows, `fail-fast: false`,
      version from the installed `package.json`, `init shop --dry-run` for
      `vite`, `start`, `next`). The three dry-runs pass locally from
      `dist/cli.mjs` on Windows.
- [x] 3. `ci.yml`: job `package` calling `package.yml`, with no `needs`, so it
      runs beside `check`.
- [x] 4. `release.yml`: `verify` (tag matches `package.json`, `pnpm check`) →
      `package` (calls `package.yml`) → `publish` (`needs: package`, downloads
      `package`, unchanged otherwise). Its own pack and smoke steps are gone.
- [x] 5. `ci.yml`: job `actionlint` with `docker://rhysd/actionlint:1.7.12`
      (latest release, 2026-12-03). Run locally with the official Windows
      binary 1.7.12 (sha256 checked against the release's `checksums.txt`; run
      with the user's permission): exit 0 on every workflow
      (`evidence/actionlint-pass.txt`); on a throwaway git repository whose
      `release.yml` calls `packge.yml`, exit 1 with a `workflow-call` error
      (`evidence/actionlint-broken-uses.txt`). No local shellcheck, so the
      `run:` scripts are first checked by the CI job; nothing needed fixing
      locally.
- [x] 6. AGENTS.md's Release conventions line names `package.yml` and the
      script. `package.json` and `CHANGELOG.md` have no diff.

## Decisions made while building

- `npm pack` runs with `--loglevel=error`: `spawnRunner` mixes stderr into
  the output it returns, and an npm notice or warning there would break the
  JSON. Errors come only with a non-zero exit, which is reported first.
  Spec: unchanged.
- The entry guard is an exported `isEntryPoint(moduleUrl, scriptPath)`, the
  same check as `scripts/upstream-watch.ts`, so a test can prove that
  importing the module runs nothing. Spec: unchanged.
- The `release.yml` verify job no longer runs `pnpm build`; `package.yml`
  builds. Spec: unchanged.

## Noticed, not touched

- `scripts/upstream-watch.ts` has the same entry guard inline; it could use
  `isEntryPoint`.

## How to see it

- `pnpm build && node scripts/package-check.ts` (from any folder).
- `pnpm vitest run --project fast tests/package-check.test.ts`.
- On the pull request: the jobs "package / pack and check the file list",
  "package / install and run the tarball (ubuntu-latest | windows-latest)"
  and "lint the workflows".

## Fix rounds
