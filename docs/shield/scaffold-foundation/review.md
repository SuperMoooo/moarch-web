# moarch-web 0.1.0, the scaffold foundation: review

Date: 2026-12-02. Round 2. Reviewed the root commit `af44e20` against the empty tree.
Verdict: worthy

Round 1's findings are all resolved (V1–V14, V16, V17, N2), except V15, which
is mostly resolved (one `package.json` reader is still duplicated; see V19).
Vision's round-1 "fix now" items from Ultron (U8, U9, U11, U13, U14, U17, S3)
are resolved. The U18–U27 fixes had no Ultron round 3: Vision read each in the
code, and their tests pass. `attack-report.md` still lists U18–U27 as "open";
that column is stale.

Checks run by Vision: tsc, ESLint (`--max-warnings 0`) and Prettier clean; the
fast suite, 27 files and 384 tests, passes.

## Must fix

None.

## Should fix

- **V18** (correctness; accepted by the user for 0.1.0, on the scaffold-hardening plan's Later list) `src/commands/update.ts:369`: `printReport` prints
  `Wrote <path> (refresh)` (`:239`) before `writeRefreshed` runs (`:381`). When
  a write fails, the plan is rolled back but the output has already said each
  file was written, then says "Nothing from this run was kept". The test at
  `tests/update.test.ts:254` hits this path without checking the output. Print
  the "Wrote" lines after the write succeeds.
- **V19** (correctness; accepted by the user for 0.1.0, on the scaffold-hardening plan's Later list) `src/commands/update.ts:136`: `JSON.parse` of
  `package.json` has no guard, and `reportMissingPackages` (`:389`) always
  calls it after the files are written. A `package.json` with merge-conflict
  markers makes a bare `update` print a raw stack trace and exit 1, after
  writing the manifest and refreshed files. `doctor` already reads the file
  safely (`src/commands/doctor.ts:55-82`); share that reader, and report "not
  valid JSON". The same unguarded parse is in `doctor.ts:124`
  (`installedVersion`).
- **V20** (correctness; accepted by the user for 0.1.0, on the scaffold-hardening plan's Later list) `src/commands/init.ts:310`, `:316`: `.env` and
  `.moarch-web.yaml` are written outside the `FilePlan`. If either write fails,
  every project file stays with no manifest and a raw stack trace, against the
  spec's "a failed write removes every file the run wrote" (`spec.md:68-70`).
  An existing `.moarch-web.yaml` is also overwritten silently instead of being
  listed as a conflict. Put both in the plan, as U23 did for `create feature`
  and `update`. `doctor --fix` fails the same raw way at `doctor.ts:255`.

## Nits

- **N1** (spec): the Shape lists `src/frameworks.ts`, which does not exist.
- **N3** `templates/ai/format-edited-file.mjs.eta:51-52`: a file on another
  Windows drive counts as inside the project.
- **N4** (spec): the refusal lists (`spec.md:270-279`, `:759`) omit `index`
  (U2) and names whose code names repeat an existing feature's (U21). U19's
  decision (`spec.md:771`) has no Stark row.
- **N5** `src/commands/update.ts:317`, `:350`: the whole catalog is rendered
  twice; split one rendering instead.

## Ultron's open findings

- **U7** (low): accepted by the user. The responses without headers are never a
  document. Carried into A5.
- **U10** (low): accepted by the user. Needs a planted symlink. Carried into A1.
- **U12** (low): accepted by the user. Dev and preview only. Carried into A5.
- **U15** (low): accepted by the user. Browsers never send an absolute-form
  request line. Carried into A5.
- **U16** (low): accepted by the user. `connect-src 'self'` blocks the call.
  Carried into A6.
- **S4** (suspected): accepted by the user for 0.1.0. Carried into A6.
- **S5** (suspected): accepted by the user. moarch-web's own CI; in the plan's
  Later.
- **S6** (suspected): accepted by the user. Needs an API that decodes twice.
  Carried into A5.
- **S7** (suspected): accepted by the user for 0.1.0. A line in the generated
  `docs/DEPLOY.md` (light resolves `API_URL` once at start) would close it.
  Carried into A4.
- **S8** (suspected): accepted by the user. The spec's approved exception.
- EDITH's **F3**: accepted by the user; the real nginx run belongs to A4.
  **F4**: accepted by the user here; brief B1 owns it.

## What is good

Every fix came with a test that was red before it, several confirmed by
mutation. One write pattern (`FilePlan` then `writePlan`) now covers
`create feature` and `update`. Fast-suite checks of the Docker-only config
(`tests/nginx-paths.test.ts`, `tests/light-image-config.test.ts`) are the
pattern the next feature should copy.
