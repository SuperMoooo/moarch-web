# Steady check: test report

Date: 2026-12-03. Round 2 (after Vision's V1 and V2).
Verified on: local tests on Windows 11 (Node 24.21.0, pnpm 11.29.0), with a
worktree of `main` (261b0b1) as the control. Target not run: CI on
`ubuntu-latest` and `windows-latest`, because AC2 and AC7 need the push to
`main`, which FRIDAY makes (Task 5).

| Command | Result |
|---|---|
| `pnpm check` (start and end of the session) | exit 0. tsc, ESLint and Prettier clean. 28 files, 387 passed |
| `pnpm test` on `main` (worktree) | 27 files, 384 passed |
| `GITHUB_ACTIONS=true pnpm test` | exit 0, 387 passed, every test listed with its duration |
| `pnpm build`, then `node dist/cli.mjs --version` | exit 0; prints `0.1.1` |
| `tests/lint-ignores.test.ts` ×3 | 3/3 passed each run |
| `pnpm check` with a parked proof (round 2) | exit 0, 387 passed |
| `MOARCH_WEB_SCAFFOLD_FRAMEWORK=vite vitest run --project scaffold tests/scaffold/project.test.ts -t "records every catalog file"` ×3 | 1 passed, 37 skipped each run |
| The same with `dist/` mutated to stamp 0.1.0 | 1 failed, as expected; `dist/` then rebuilt |

| Criterion | Proved by | Result |
|---|---|---|
| AC1 fast project 30 000 ms, scaffold unchanged | Vitest's resolved config (`evidence/ac1-resolved-timeouts.log`); probe tests: a 6 s test and an 11 s hook pass, a hang fails at 30000 ms, and on `main` they fail at 5000/10000 ms (`evidence/ac1-timeout-probe.log`, `ac1-timeout-probe2.log`) | pass |
| AC2 slowest Windows CI test ≤ 10 s | CI run 47073401314 at b876548: slowest on `windows-latest` 2109 ms (`update --list`), on `ubuntu-latest` 533 ms; every test listed with its duration on both (`evidence/ac2-ac7-ci-run-47073401314.log`) | pass (FRIDAY, after the push) |
| AC3 only the allowed `tests/` changes | `git diff main -- tests/`: the `cli.test.ts` pin, the scaffold test's `MOARCH_WEB_VERSION` line and import, and the new file; 384 + 3 = 387 (`evidence/ac3-tests-diff-round2.log`) | pass |
| AC4 `pnpm check` green with a parked proof | exit 0 with `proofs/A1/probe.test.ts`; on `main`, exit 1 (`evidence/ac4-*.log`) | pass |
| AC5 `isPathIgnored` test, three paths | `tests/lint-ignores.test.ts`, "eslint ignores"; mutations (no ignore, ignore widened to `docs/`) each turn one case red (`evidence/ac5-mutations.log`) | pass |
| AC6 version 0.1.1, changelog | `package.json`, `CHANGELOG.md` lines 3 and 9 (V2's wording fixed), `--version` prints `0.1.1` | pass |
| AC7 CI green on `main` | CI run 47073401314 at b876548: all 6 jobs green (check on Ubuntu and Windows; scaffold vite/start/next on Ubuntu, vite on Windows), no re-runs (`evidence/ac2-ac7-ci-run-47073401314.log`) | pass (FRIDAY, after the push) |

Behaviour 4 is proved too: a stray `docs/shield/scaffold-hardening/stray.ts`
still fails lint (`evidence/behaviour4-stray-ts-outside-proofs-still-linted.log`).
Nested proofs (`proofs/A1/nested/deeper/`) are skipped.

## Failures

None. AC2 and AC7 can only be checked after the push to `main`:

- **AC2**: read the slowest fast-suite test without its own timeout in the
  check job logs on both runners
  (`"C:\Program Files\GitHub CLI\gh.exe" run view --job <id> --log`). It must
  be at most 10 000 ms. If it is not, raise the timeout as the spec's
  Decisions say.
- **AC7**: the CI run on `main` is green, the scaffold suite included.

Notes, not bugs:
- `tests/lint-ignores.test.ts` builds `new ESLint()` with the default `cwd`,
  so it relies on Vitest running from the repo root, as `pnpm test` does.
- The evidence logs contain this machine's absolute paths, and the AC4 log
  has an `ls -la` listing. Check them before they are committed.

## Added this round

- Round 2: `evidence/ac7-scaffold-generatedwith-local-vite.log` and
  `evidence/ac3-tests-diff-round2.log` (paths redacted). No tests added.
- Round 1: no tests. `tests/lint-ignores.test.ts` (JARVIS) proves AC5, and AC3 allows
  no other new file under `tests/`.
- `evidence/`: `ac1-resolved-timeouts.log`, `ac1-timeout-probe.log`,
  `ac1-timeout-probe2.log`, `ac2-local-github-actions-reporter.log`,
  `ac2-baseline-main-windows-ci-slow-tests.log`, `ac3-tests-diff.log`,
  `ac4-check-with-parked-proof.log`, `ac4-control-main-without-ignore.log`,
  `ac5-mutations.log`, `behaviour4-stray-ts-outside-proofs-still-linted.log`.

## Risk areas the changes touch

- none. Only test, lint and reporter configuration, a version number and
  documentation changed. Nothing under `src/` or `templates/` changed.
