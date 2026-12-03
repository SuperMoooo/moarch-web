# Scaffold hardening: plan

Mode: harden
Goal: make moarch-web 0.1.0, the CLI and the projects it generates, safe and
correct for the developers who run it on their own machines and deploy what it
generates, without adding behaviour. The scaffold foundation was planned as
one feature of 36 acceptance criteria and 18 tasks, far over the size limit.
Each Ultron round re-attacked all of it and found new edges. So it ships as it
stands after EDITH round 4 and a second Vision review, with the U18–U27 fixes
inside it, and its remaining attack surface is hardened here, one area at a
time. The initiative is done when moarch-web is published on npm, Ultron has
attacked each chosen area once, and every finding sorted as `fix` has shipped
in a brief that fits the size limit and been published.
Targets: the CLI on Node 24 (`.nvmrc`) on Ubuntu and Windows (the fast suite
runs on both in CI); generated projects on Ubuntu for every framework and on
Windows for light (the scaffold suite); the light Docker image built on Linux
in CI and on Docker Desktop on Windows; the e2e tests in Chromium. U18 showed
that a fix proved only on Docker Desktop for Windows can fail on a Linux build,
so every proof about the light image must also run in
`tests/scaffold/docker.test.ts` on Linux CI, not only in
`docker-desktop.test.ts` (EDITH's F3).
Size limit: each feature has at most 8 acceptance criteria and 6 tasks, in one part of the product.

## Decisions for the whole initiative
- Ship scaffold-foundation before any attack here. Ultron round 3 on the whole
  feature is dropped, and Vision round 2 decides whether it is worthy.
  Hardening mode needs a base branch that holds the code, and
  `feature/scaffold-foundation` has no commits yet. (User, 2026-12-02.)
- The user created the GitHub repository (`SuperMoooo/moarch-web`, the URL in
  `package.json`). B0 went straight onto `main` as the repository's first
  commit, without a pull request (user, 2026-12-02), so its push is CI's first
  run. Every later brief ships through a pull request against `main`.
- moarch-web is published on npm (user, 2026-12-02), through B2. After that,
  each fix brief's version bump is published the same way, so the fixes reach
  people who install it.
- Ultron attacks each area once, in hardening mode, in the order below. Each
  run adds proof tests to the same suite, so the runs go one after another.
  Proofs move to `proofs/<area>/` until a fix brief takes them back. The first
  attack waits for B1, which keeps parked proofs out of ESLint: today
  `eslint .` lints `docs/` with the type-aware project service, and
  `tsconfig.json` does not include `docs/`, so a parked `*.test.ts` would fail
  `pnpm check`. (`.prettierignore` already skips `docs/shield/`.)
- Ultron in hardening mode gets only files and risk areas, so every open
  finding an area should re-check is named in its "Carried in" cell and in his
  prompt.
- Findings are sorted with the user after each audit. `fix` is proposed for
  critical and high. `later` is proposed for medium and low, unless the fix is
  a line or two.
- No new behaviour. A fix that needs a product decision goes back to the user
  as a grilling question in its brief. A wider change goes under Later.
- The ADRs stay as they are (`docs/adr/0001`–`0007`). In particular, the
  always-on security baseline (ADR 0005) and the browser calling only its own
  API path (ADR 0006) are the rules these attacks test against. One exception
  is already approved in the scaffold-foundation spec: light has no web
  server, so its nginx sends `script-src 'self'` without a nonce. Ultron
  reports a missing nonce on light as an accepted exception, not a finding.

## Attacks

Run after B1 merges, through `/fury scaffold-hardening` (re-plan). The order is
by the highs found so far: A1 held U1 and U20, A2 held U19, A4 held U18. A5
goes before A4 because light's dev forwarding and Vite headers import A5's
`templates/common/src/server/` (`forwarding.ts`, `security-headers.ts`), so a
fix there changes light too, and A4 then attacks the result.

| Area | Code | Risk areas | Carried in | Audit | Status |
|---|---|---|---|---|---|
| A1 CLI processes and files | `src/processes.ts`, `src/disk.ts`, `src/file-plan.ts` (`checkPlan`, `writePlan`), `src/commands/init.ts`, `src/commands/update.ts`, `src/refresh.ts` | a cloned project's files reaching processes (planted commands, shims, PATH); writes that leave the project (symlinks, junctions); a failure that leaves half-written files; Windows and Ubuntu | U10, the U1, U20 and U23 (`update`) fixes | — | waiting |
| A2 create feature and codegen | `src/openapi.ts`, `src/feature.ts`, `src/naming.ts`, `src/render.ts` (`stringLiteral`), `src/commands/create-feature.ts`, `templates/feature/`, `templates/common/scripts/pull-openapi.ts.eta`, `templates/common/openapi-ts.config.ts.eta` | an untrusted API description reaching generated code, identifiers and the terminal; names that collide; a failure that leaves a half-written feature | the U19, U21–U24 fixes | — | waiting |
| A5 medium and heavy servers, and the shared server code | `templates/start/`, `templates/next/`, `templates/common/src/server/`, `templates/common/src/config/` | the Origin check and `APP_ORIGIN`; `X-Forwarded-*`; redirects; security headers and CSP; caching; request bodies; server config reaching the browser; requests to other hosts | U7, U12, U15, S6, the U25 fix | — | waiting |
| A4 light image | `templates/vite/` (nginx config, entrypoint, dev forwarding, `vite.config.ts`), `templates/docker/` | environment values reaching the nginx config; path normalising; light's own headers, CSP and caching; TLS to the API; retries and timeouts; DNS resolved once at start; Linux and Windows builds | F3, S7, S8, the U18 and U27 fixes | — | waiting |
| A3 doctor and manifest | `src/doctor.ts`, `src/commands/doctor.ts`, `src/commands/project-steps.ts`, `src/manifest.ts`, `src/version-floors.ts`, `src/package-versions.ts`, `src/terminal.ts`, `src/output.ts`, `src/text-diff.ts` | text from a cloned project reaching the terminal; what `doctor --fix` writes and runs; version floors (supply chain) | the U26 fix | — | waiting |
| A6 client, agents and CI | `templates/common/src/lib/api/`, `templates/ai/`, `templates/ci/`, `templates/common/pnpm-workspace.yaml.eta`, `templates/common/eslint.config.ts.eta`, `templates/common/docs/SECURITY.md.eta` | client URLs off the origin; agent permissions; the lint gates; the CI workflow; supply chain | U16, S4 | — | waiting |

## Briefs

| # | Brief | Depends on | Ultron | Status |
|---|---|---|---|---|
| B0 | scaffold-foundation ([folder](../scaffold-foundation/)) | — | dropped round 3 | shipped (CI green on `main` at `ecc3077`) |
| B1 | [steady-check](../steady-check/) | B0 | no | shipped (straight to `main`, user 2026-12-03) |
| B2 | npm-release | B1 | yes | workflow prepared outside the line (user, 2026-12-02); not yet run |

Fix briefs are added here after each area's audit is sorted.

### B0 scaffold-foundation
The feature already on the line. It is not re-planned here. It was committed
straight to `main` as the repository's first commit (user, 2026-12-02), so
Vision round 2 reviews that commit against the empty tree, and a fix it asks
for goes to `main` through a pull request. The push is the repo's first CI
run, the first scaffold-suite run on Ubuntu, and the first run of
`tests/scaffold/docker.test.ts`. Failures there, including F4's timeouts on
the Windows runner if they show, are fixed in B0 before it is marked shipped.
Done when: Vision rules 0.1.0 worthy, and CI is green on `main`.

### B1 steady-check
`pnpm check` has to stay reliable for every fix brief that follows, and it has
two weak spots. First, the fast suite's tests that start real processes run on
Vitest's 5000 ms default timeout, which the fast project in `vitest.config.ts`
does not set. One run in EDITH's round 4 failed with five timeouts (F4). Give
those tests an explicit timeout with measured headroom, or make them start
fewer processes, without weakening what they prove. Second, `eslint .` would
fail on proof tests parked under `docs/shield/*/proofs/`, so ESLint has to
skip that folder.
Done when: the fast project sets an explicit timeout, and the slowest
process-starting test on the Windows CI runner takes at most a third of it; a
parked `*.test.ts` under `docs/shield/` leaves `pnpm check` green; CI is green
on Ubuntu and Windows.

### B2 npm-release
moarch-web becomes installable from npm. `package.json` already names the
binary, the published files, the licence and the repository, but nothing
publishes it. Add a release workflow that runs on a version tag, runs
`pnpm check` and `pnpm build`, and publishes with provenance through npm's
trusted publishing, so no npm token is stored in the repository. Before
publishing, it packs the tarball, installs it in an empty folder on Ubuntu and
Windows, and runs `moarch-web --version` and `init --dry-run` from it, so a
file missing from `files` fails the release instead of reaching users. The
README says how to install and run it.
Done when: pushing the tag for 0.1.1 publishes it on npm with provenance;
`npx moarch-web@0.1.1 init shop --framework vite --dry-run` works on Ubuntu and
Windows; a tarball missing `templates/` fails the workflow. (0.1.1, not 0.1.0:
B1 bumped the version, and 0.1.0 is never published. User, 2026-12-03.)

Prepared on 2026-12-02 at the user's request, outside the line:
`.github/workflows/release.yml` stages the version with `npm stage publish`
instead of publishing it, so it goes live only when the maintainer approves it
on npmjs.com with two-factor authentication. The trusted publisher on npmjs.com
allows only `npm stage publish`, with the environment `npm`. The smoke test was
run by hand on Windows (the packed tarball installs, prints `0.1.0`, and
`init --dry-run` works; a tarball without `templates/` exits 1). Still to do on
the line: EDITH and Ultron on the workflow, and the first tagged run. That smoke
test ran on 0.1.0; the tagged run checks 0.1.1.

## Later
- 2026-12-02, from Fury (scaffold-hardening): the generated `api-error` reads
  FastAPI's `detail` for 422 field errors, but moarch-py 0.5.2 sends
  `error.fields`. That is new behaviour, a build brief, not hardening.
- 2026-12-02, from the plan review (scaffold-hardening): S5, the
  upstream-watch token in moarch-web's own `.github/workflows/upstream-watch.yml`
  and `scripts/upstream-watch.ts`, is in no area. It is the repo's own CI, not
  generated code.
- 2026-12-02, from Vision (scaffold-foundation): V18, `update` prints "Wrote
  <path>" before it writes (`src/commands/update.ts:369`). In A1's code.
- 2026-12-02, from Vision (scaffold-foundation): V19, `update` crashes with a
  stack trace after writing when `package.json` is not valid JSON
  (`src/commands/update.ts:136`; also `src/commands/doctor.ts:124`). In A1's
  code.
- 2026-12-02, from Vision (scaffold-foundation): V20, `init` writes `.env` and
  `.moarch-web.yaml` outside the `FilePlan`, so a failed write leaves the
  project without a manifest (`src/commands/init.ts:310`, `:316`; also
  `doctor --fix` at `src/commands/doctor.ts:255`). In A1's code.
- 2026-12-02, from Vision (scaffold-foundation): nits N1, N3, N4, N5 in
  `scaffold-foundation/review.md`.
- 2026-12-02, from HERBIE (scaffold-foundation): H6, one base class for the
  errors a person can act on, caught once in `runProgram` (`src/cli.ts`), and
  `no-restricted-imports` in `eslint.config.ts` for `node:fs` writes outside
  `src/file-plan.ts`. Closes the kind behind V19 and V20; fits A1's fix brief.
- 2026-12-02, from HERBIE (scaffold-foundation): H7, `src/manifest.ts:212-218`
  names every read failure "no manifest"; read through `readIfExists` and
  name other errors as they are.
- 2026-12-02, from CI (scaffold-foundation): a generated project opened
  through a Windows 8.3 short path (`C:\Users\RUNNER~1\…`) fails its own
  tests: the `@` alias in `templates/common/vitest.config.ts.eta` resolves to
  the short path, which Vite cannot serve. The scaffold suite now builds under
  the long path; whether real users meet this is open.
- 2026-12-02, from HERBIE (scaffold-foundation): H8, `pascalCase` in
  `src/feature.ts:49` repeats `capitalize` in `src/naming.ts:87`.
- 2026-12-03, from the spec review (steady-check): `src/processes.ts` has no
  kill or timeout, so a test that times out leaves its child process running,
  and on Windows the orphan can lock its temp folder (EBUSY in the
  `afterEach` cleanup). In A1's code.
- 2026-12-03, from Vision (steady-check): V3, the evidence logs in
  `steady-check/evidence/` carry this machine's user-profile path and an
  `ls -la` listing, in a public repository. Accepted by the user.
- 2026-12-03, from Vision (steady-check): nits N1–N4 in
  `steady-check/review.md`. Accepted by the user.
- 2026-12-03, from JARVIS (steady-check): `corepack pnpm check` fails on the
  maintainer's machine, because corepack's pnpm is 12.23.0 and the inner
  `pnpm typecheck` refuses the 11.29.0 that `packageManager` pins. AGENTS.md
  says "`corepack pnpm` works without a global install", which no longer
  holds there.
- 2026-12-03, from JARVIS (steady-check): the first `isPathIgnored` call in
  `tests/lint-ignores.test.ts` takes about 1.5–2 s while ESLint loads
  `eslint.config.ts`.
