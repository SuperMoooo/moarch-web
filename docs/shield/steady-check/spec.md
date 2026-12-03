# Steady check

Initiative: [scaffold-hardening](../scaffold-hardening/plan.md), brief B1
Issue: none

## Problem

`pnpm check` is the gate every fix brief in this initiative passes through,
locally and in CI on Ubuntu and Windows. It has two weak spots.

First, the fast suite's tests that start real processes (pnpm, node, Prettier
through a project's own install) run under Vitest's 5000 ms default timeout,
because the `fast` project in `vitest.config.ts` sets none. How long they take
depends on how busy the machine is: on an idle Windows machine on 2026-12-03
the slowest took 0.7–1.5 s, on a quieter run in EDITH's round 4 the
planted-commands `doctor` test took 4117 ms and 3680 ms, and on a busy run five
of them failed at 5076–7722 ms with nothing else wrong (F4,
`../scaffold-foundation/test-report.md`,
`../scaffold-foundation/evidence/round4-check-run1-timeouts.log`). CI's
`windows-latest` runner is slower than a developer machine, so the check job
can go red at random.

Second, Ultron's hardening runs park their proof tests under
`docs/shield/<initiative>/proofs/<area>/` (here
`docs/shield/scaffold-hardening/proofs/A1/`, and so on) until a fix brief moves
them back into `tests/`. `eslint .` lints those files with the type-aware
project service, and `tsconfig.json` does not include `docs/`, so ESLint fails
on each with "was not found by the project service" (reproduced on
2026-12-03). A parked proof would turn `pnpm check` red before any attack could
finish.

## Behaviour

Nothing changes in what the CLI does. For the people who work on it:

1. `pnpm check` (and `pnpm test`) runs the fast suite with a 30-second
   timeout for each test and each hook. An asynchronous test that hangs
   fails after 30 s instead of 5 s, with Vitest's usual timeout message. A
   test that blocks the event loop (`spawnSync`, as in
   `tests/light-image-config.test.ts`) is reported as timed out only once it
   returns, as today. The tests that set their own timeout (the formatting
   tests, 120 000 ms) keep it.
2. The scaffold project's own timeouts (1 200 000 ms) are unchanged.
3. Every file under `docs/shield/<initiative>/proofs/`, at any depth, is
   skipped by `eslint .`. Vitest does not run it either: the fast project
   includes only `tests/**`. Prettier already skips `docs/shield/`, and `tsc`
   does not include `docs/`. So `pnpm check` stays green with parked proofs.
4. A `.ts` file anywhere else under `docs/` is still linted, so it still
   fails the project service. A stray file outside `proofs/` stays visible.
5. On CI, the check job's log lists every fast-suite test with its duration,
   on both runners, so the margin on Windows can be read from the log.
   Locally, the output stays as it is.

## Acceptance criteria

- **AC1**: In `vitest.config.ts`, the `fast` project sets `testTimeout` and
  `hookTimeout` to 30 000 ms (or the raised value Task 5 records). The
  `scaffold` project's values are unchanged.
- **AC2**: In the `windows-latest` check job's log for the pushed commit,
  every fast-suite test without its own timeout takes at most a third of
  the fast project's `testTimeout`. The log also shows those durations for
  `ubuntu-latest`.
- **AC3**: Between `main` before this change and after it, no file under
  `tests/` changes except the new lint-ignore test and the version pin in
  `tests/cli.test.ts`, which follows `package.json` to 0.1.1, and the
  manifest's `generatedWith` in `tests/scaffold/project.test.ts`, which
  asserts `MOARCH_WEB_VERSION`. With `pnpm test` on
  Windows, the collected test count is the earlier count plus the new
  tests.
- **AC4**: With a file `docs/shield/scaffold-hardening/proofs/A1/probe.test.ts`
  present, `pnpm check` exits 0.
- **AC5**: A fast-suite test asks ESLint, through its Node API
  (`isPathIgnored`), about three `.ts` paths. Under
  `docs/shield/<initiative>/proofs/<area>/`: ignored. Under `tests/`: not
  ignored. Under `docs/` outside `proofs/`: not ignored.
- **AC6**: `package.json` says `0.1.1`. `CHANGELOG.md` has a
  `## 0.1.1 — unreleased` entry above 0.1.0's, written for the people who
  use the CLI: it says that nothing in what the CLI does has changed. The
  0.1.0 heading reads `## 0.1.0 — not published`.
- **AC7**: The CI run for the commit pushed to `main` is green: the check
  job on Ubuntu and Windows, and the scaffold suite. A job that failed for
  a reason outside this change (network, a registry) may be re-run once,
  and the re-run is recorded in the test report.

## Out of scope

- Making the process-starting tests faster, or sharing projects between
  them. It would weaken the U20 planted-command proofs.
- Killing a test's child processes when it times out. `src/processes.ts`
  has no kill or timeout, so a timed-out async test leaves its child
  running, which on Windows can lock its temp folder. That is A1's code,
  and it goes on the plan's Later list.
- Any change to `src/`, `templates/`, the scaffold suite or its timeouts,
  except the one version assertion in `tests/scaffold/project.test.ts` (see
  Decisions).
- Tagging or publishing any version. That is B2.
- Ultron's attacks on the areas. They start after this brief ships.

## Shape

- `vitest.config.ts`: `testTimeout` and `hookTimeout` on the `fast`
  project, with a comment giving the reason (F4: process-starting tests on
  busy machines and slow Windows runners). On CI (`process.env.CI`), the
  reporters list every test with its duration (Vitest's `verbose` reporter,
  plus the `github-actions` reporter that CI gets today). Locally, the
  reporter is the default. This way `.github/workflows/ci.yml` and the
  `pnpm check` script stay as they are.
- `eslint.config.ts`: `docs/shield/*/proofs/` added to the global `ignores`,
  with a comment giving the reason (parked Ultron proofs stay outside
  `tsconfig.json` until a fix brief moves them back).
- `tests/lint-ignores.test.ts` (new): uses `ESLint` from `eslint` and
  `isPathIgnored`, with `.ts` paths. ESLint 10 reports any file it has no
  config for (`.md`, `.txt`) as ignored, so the test needs `.ts` paths to
  mean anything. It writes no files.
- `package.json` version 0.1.1, and a `CHANGELOG.md` entry.
- `docs/shield/scaffold-hardening/plan.md`: B1's status and link, B2's
  version, and the Later entry for killing child processes.

Runs on: Node 24 (`.nvmrc`), `pnpm check` on Ubuntu and Windows (local and
CI).

## Decisions

- Timeout of 30 s for tests and hooks in the fast project. If Windows CI
  measures a test above 10 s, the timeout goes up to three times the
  slowest measured test, rounded up to the next 10 s, and the run is
  repeated. (User, 2026-12-03.)
- The fix is the timeout only. No test is made to start fewer processes,
  so no proof gets weaker. (User, 2026-12-03.)
- The user installs `gh` (`winget install GitHub.cli`, `gh auth login`)
  so that the stations can read the Windows job's log. If it is not
  installed, the user pastes that job's log. (User, 2026-12-03.)
- The ESLint ignore is the narrow `docs/shield/*/proofs/`, not all of
  `docs/`. (User, 2026-12-03.)
- A fast-suite test keeps the ignore from regressing. (User, 2026-12-03.)
- The version goes up to 0.1.1, with a changelog entry, and the brief ships
  straight to `main` without a pull request. This overrides, for this brief,
  the plan's "every later brief ships through a pull request". (User,
  2026-12-03.)
- 0.1.0 is never published. The first npm release is 0.1.1, through B2,
  whose "Done when" names 0.1.1 instead of 0.1.0. The changelog keeps the
  0.1.0 section, titled `## 0.1.0 — not published`. (User, 2026-12-03.)
- `tests/cli.test.ts` pins the CLI's own version. It follows the bump to
  `"0.1.1"`, and the assertion stays as strict as it was. AC3 allows that one
  change. (User, 2026-12-03, at JARVIS's hand-off.)
- `tests/scaffold/project.test.ts` expected the generated manifest's
  `generatedWith` to be `"0.1.0"`, which the bump breaks in every scaffold
  job (Vision's V1). It asserts `MOARCH_WEB_VERSION` instead, which is just as
  strict and survives the next bump. (User, 2026-12-03.)
- Vision's V3 (machine paths in the evidence logs) and nits N1–N4 are
  accepted as they are. (User, 2026-12-03.)
- Pushing straight to `main` leaves CI after the push as the only gate. So
  `pnpm check` passes on Windows locally before the push. If CI then goes
  red on `main`, the fix goes forward at once, and the commit is reverted
  if the fix is not obvious.

## Risk

Ultron: no. The change touches none of authentication or permissions, user
data, payments, or input. Only test, lint and reporter configuration
change, and the published CLI behaves as before. The one operational risk is
a red `main` after a direct push (see Decisions).

## Tasks

1. Set `testTimeout` and `hookTimeout` to 30 000 ms on the fast project in
   `vitest.config.ts`, with the comment. (covers AC1, AC3)
2. Test first, add `tests/lint-ignores.test.ts` (fails), then add
   `docs/shield/*/proofs/` to ESLint's ignores (passes). Check by hand that
   `pnpm check` passes with a parked
   `docs/shield/scaffold-hardening/proofs/A1/probe.test.ts`, then remove
   it. (covers AC4, AC5)
3. On CI only, have Vitest list every test with its duration. (covers AC2)
4. Bump `package.json` to 0.1.1, add the changelog entry, retitle 0.1.0's
   heading, and update `scaffold-hardening/plan.md`: B2's version (0.1.1 in
   its Done when and smoke-test notes), and the Later entry for child
   processes. (covers AC6)
5. After the push to `main`, read the slowest fast-suite test on each
   runner against a third of the timeout. Raise the timeout as the
   Decisions say if needed. Confirm that CI is green. (covers AC2, AC7)
