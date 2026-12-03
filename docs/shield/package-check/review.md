# Package check: review

Date: 2026-12-03. Round 1.
Verdict: worthy (AC5 and AC7 assume their CI run on the pull request passes;
FRIDAY reads it)

## Must fix

None.

## Should fix

- **V1** (accepted by the user, 2026-12-03; rules, docs accuracy) `AGENTS.md:121`,
  `.github/workflows/package.yml:4`: both say the package check runs on
  "every push and pull request", but `ci.yml` runs on pushes to `main` and on
  pull requests only; a feature branch pushed with no pull request gets no
  package check. AGENTS.md is the rulebook agents act on. Fix: "every pull
  request and every push to `main`".
- **V2** (accepted by the user, 2026-12-03; tests) `scripts/package-check.ts:170`, `:172`: two choices of the
  entry have no test: it works in `REPOSITORY_ROOT`, not the current folder,
  and a `"wrong files"` result exits 1. The one test of the real entry always
  ends in `"listing failed"` (empty PATH). Changing line 172 to
  `result.kind === "listing failed" ? 1 : 0`, or line 170 to
  `process.cwd()`, keeps all 23 tests green, and the first change would let
  the pack job print wrong files and still pass. Fix: an `exitCodeFor(result)`
  tested for all three kinds; a test that `REPOSITORY_ROOT` holds the
  `package.json` named `moarch-web`.
- **V3** (accepted by the user, 2026-12-03; rules, comment; same kind as U1) `scripts/package-check.ts:163-166`:
  `isEntryPoint`'s doc comment does not say it compares the real path in
  `import.meta.url` with `process.argv[1]` as typed, so it is false through a
  symlink or junction and the script then exits 0 silently.

## Nits

- **V4** (accepted by the user, 2026-12-03; rules) `scripts/package-check.ts:38-39`: the result kinds
  `"wrong files"` and `"listing failed"` hold spaces; the repo's
  discriminated unions are kebab-case (`src/commands/project-steps.ts:91-94`).
- **V5** (accepted by the user, 2026-12-03; comments) `scripts/package-check.ts:6-7`, `:17`: "what npm always
  adds" is not true of `CHANGELOG.md`, which `files` lists;
  `.github/workflows/package.yml:76` "Renders every template" is one
  framework's templates, never `templates/feature/` or `ui-plain/`.

## Ultron's open findings

- **U1** (medium; accepted by the user, 2026-12-03): can be accepted, on two conditions: a Later entry naming
  both scripts (`package-check.ts` and `upstream-watch.ts:427`, to be fixed
  with one shared `realpathSync` guard), and V3's doc line. The pack job runs
  from `GITHUB_WORKSPACE`, a real folder, and a skipped run prints nothing
  where every real run prints a line.
- **U2** (low; accepted by the user, 2026-12-03): can be accepted. It fails closed in every traced case; the
  cost is a misleading reason. Keeping stderr apart changes `ProcessRunner`
  and `ProcessResult`, which every command uses: outside B3, for Later.
- **S1**: already in the plan's Later for B4.
- **S2**: not written down anywhere, and B5 keeps `ci.yml`'s own jobs on
  tags, so no brief would pin the actionlint image by digest. Add it to Later.

## What is good

Fails closed on every listing failure and never passes an empty template
list; the comparison is a pure function and npm and git are injected, so the
fast suite needs no pack; the real entry is tested by starting `node` with an
empty PATH; every by-hand criterion has a kept evidence file, including the
broken-`uses:` actionlint proof; the workflow comments say why (retention,
the sparse checkout, why `publish` stays in `release.yml`, why the package
job runs beside `check`). The next feature should copy these.
