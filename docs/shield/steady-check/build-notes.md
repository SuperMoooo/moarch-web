# Steady check: build notes

Branch: `feature/steady-check` from `main`
Test command: `pnpm test` (fast suite); `pnpm check` for the whole gate
Analyzer command: `pnpm typecheck && pnpm lint && pnpm format:check`

## Tasks

- [x] 1. Fast-suite timeout: `vitest.config.ts` sets `testTimeout` and
  `hookTimeout` to `FAST_TIMEOUT_MS` (30 000) on the `fast` project, with the
  reason (F4). The `scaffold` project is untouched.
- [x] 2. ESLint skips parked proofs: `tests/lint-ignores.test.ts` written
  first (the proofs-path case failed, the other two passed), then
  `docs/shield/*/proofs/` added to the global `ignores` in `eslint.config.ts`
  (all three pass). By hand: with
  `docs/shield/scaffold-hardening/proofs/A1/probe.test.ts` present,
  `pnpm check` exited 0 (28 files, 387 tests), and the file was then removed.
- [x] 3. Durations on CI: `vitest.config.ts` uses the `verbose` and
  `github-actions` reporters when `GITHUB_ACTIONS` is `"true"`, and Vitest's
  own default otherwise. Checked locally with `GITHUB_ACTIONS=true`: every
  test is printed with its duration in ms.
- [x] 4. Version and records: `package.json` is 0.1.1, `CHANGELOG.md` has a
  `0.1.1 — unreleased` entry and `0.1.0 — not published`,
  `tests/cli.test.ts:23` pins 0.1.1 (see Decisions), and
  `scaffold-hardening/plan.md` now has B1 on the line, B2's Done when and its
  smoke-test note at 0.1.1, and the Later entry for killing child processes.
- [ ] 5. After the push to `main`: read the timings on both runners and
  confirm CI is green. This needs the push, so it falls to EDITH and FRIDAY.

## Decisions made while building

- The CI reporters switch on `process.env["GITHUB_ACTIONS"] === "true"`,
  not `process.env.CI`. Vitest itself adds the `github-actions` reporter only
  on that variable (its `configDefaults.reporters` in 5.1.2), and that
  reporter only makes sense on GitHub. Setting `reporters` replaces Vitest's
  default list, so `github-actions` is named again to keep CI's annotations.
  Docs: https://vitest.dev/guide/reporters. Spec: unchanged (Shape named
  `process.env.CI` as the example).
- `reporters` sits on the root `test` config, not on the `fast` project:
  Vitest reads reporters only at the root. So the scaffold suite's CI log
  also lists every test with its duration. Spec: unchanged; the Behaviour
  promises durations for the check job, and the scaffold job's longer log is
  a side effect.
- `tests/cli.test.ts:23` asserted `packageJson.version` is `"0.1.0"`. The
  bump to 0.1.1 that the spec asks for turns it red, so the pin now says
  `"0.1.1"`. The assertion stays exactly as strict. Spec: changes AC3 ("no
  file under `tests/` changes except the new lint-ignore test"); approved by the user
  2026-12-03.

## Noticed, not touched

- `corepack pnpm check` fails on this machine: corepack's pnpm is 12.23.0,
  and the inner `pnpm typecheck` refuses because `packageManager` pins
  11.29.0. Plain `pnpm check` (the global pnpm is 11.29.0) works. AGENTS.md
  says "`corepack pnpm` works without a global install", which no longer
  holds here.
- `tests/lint-ignores.test.ts`: the first `isPathIgnored` call takes about
  1.5–2 s, the time ESLint takes to load `eslint.config.ts`.

## How to see it

- `pnpm check`: the whole gate, now with the 30 s timeout.
- Park a proof: create `docs/shield/scaffold-hardening/proofs/A1/x.test.ts`,
  run `pnpm lint` (clean), then delete it.
- CI-style output: `GITHUB_ACTIONS=true pnpm test` lists every test with its
  duration.

## Fix rounds

- 2026-12-03, from Vision: V1 and V2 (V3 and N1–N4 accepted by the user).
  - V1: `tests/scaffold/project.test.ts`, "records every catalog file's
    hash, and none for what is generated later (AC10)", now expects
    `generatedWith: MOARCH_WEB_VERSION` (imported from `src/version.ts`)
    instead of `"0.1.0"`, as the user chose. With `dist/` built at 0.1.1,
    `MOARCH_WEB_SCAFFOLD_FRAMEWORK=vite vitest run --project scaffold
    tests/scaffold/project.test.ts -t "records every catalog file"`: 1 passed.
    The red run with the old literal was not repeated. Vision traced it
    (`src/version.ts:4` → `src/commands/init.ts:188` → `generated_with:
    0.1.1`).
  - V2: `CHANGELOG.md`'s 0.1.1 entry no longer claims the test suite
    "skips the security proofs". It says nothing the CLI does or generates
    changed, and only the repository's own checks did.
  - `pnpm check`: exit 0, 28 files, 387 passed.
  - Files: `tests/scaffold/project.test.ts`, `CHANGELOG.md`.
  - Proved on: Windows (local), light only. Medium, heavy and the Ubuntu
    scaffold jobs run on the push to `main` (AC7).
