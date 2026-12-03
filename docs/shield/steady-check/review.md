# Steady check: review

Date: 2026-12-03. Round 2.
Verdict: worthy

## Round 1, checked first

- **V1** (must fix; `tests/scaffold/project.test.ts` pinned
  `generatedWith: "0.1.0"`): resolved. The test now asserts
  `MOARCH_WEB_VERSION`, the value `init` stamps (`src/version.ts:4` →
  `src/commands/init.ts:188`), still as an exact match. `tests/cli.test.ts:23`
  still pins `package.json`'s version. Mutation evidence shows the test goes
  red when the stamp drifts
  (`evidence/ac7-scaffold-generatedwith-local-vite.log`). No other file under
  `tests/scaffold/` holds a version literal.
- **V2** (should fix; changelog wording): resolved. `CHANGELOG.md:5-7` no
  longer suggests security checks were switched off.
- **V3** (machine paths in round 1's evidence logs): accepted by the user.
  The round 2 logs use `<repo>`.
- **N1–N4** (nits): accepted by the user.

## Must fix

None.

## Should fix

None.

## Nits

None new.

## Ultron's open findings

None. Ultron did not run (Risk: no; EDITH found no risk area).

## Still open, by design

AC2 (the slowest fast-suite test in the Windows and Ubuntu check-job logs is
at most 10 000 ms) and AC7 (CI green on `main`, all four scaffold jobs
included) can only be read after FRIDAY pushes to `main` (Task 5). That run is
also the first CI run of the V1 fix on medium, heavy and Ubuntu.

## What is good

The V1 fix asserts the value the product itself stamps, so the next bump
cannot break it the same way, and it was proved by mutation in the failing
direction, as the AC5 guard was. The next feature should copy both.
