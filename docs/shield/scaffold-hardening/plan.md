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
- moarch-web is published on npm (user, 2026-12-02), through B3–B6 (B2 was
  split). After that,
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

- B3, B4, B5 and B6 bump no version: all four ship as 0.1.1, which stays
  unpublished until B6 tags it. This overrides AGENTS.md's bump in every pull
  request, for these briefs only, and each brief's spec says so (user, 2026-12-03). After B5, each fix brief
  bumps as AGENTS.md says.
- The release briefs (B3–B6) come before the area attacks (user,
  2026-12-03).

## Attacks

Run after B6 ships, through `/fury scaffold-hardening` (re-plan), so 0.1.1
is on npm first and each area's fixes go out as a patch through the guarded
release (user, 2026-12-03). The order is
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
| B2 | npm-release | B1 | yes | dropped: split into B3–B6 at Stark's grilling (2026-12-03) |
| B3 | [package-check](../package-check/) | B1 | no | shipped (pull request) |
| B4 | release-guard | B3 | yes | waiting |
| B5 | release-pins | B4 | no | waiting |
| B6 | first-release | B5 | no | waiting |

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

### B2 npm-release (dropped: split into B3–B6)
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

Grilled by Stark on 2026-12-03, with Reed. The answers grew B2 past the size
limit (about 11 criteria and 8 tasks), so Fury split it into B3–B6 below. The
user's answers, settled for those briefs:
- Done when, for staging: the tag run stages 0.1.1; after the maintainer
  approves it, npmjs.com shows provenance for it, and
  `npx moarch-web@0.1.1 init shop --framework vite --dry-run` passes on
  Windows (by hand) and on Ubuntu (a `workflow_dispatch` job that installs
  from the registry). Both checks come after approval, as FRIDAY's last step.
  `GLOSSARY.md` gets "staged" and "published" as two terms.
- No version bump: 0.1.1's changelog heading gets its date, and the tag
  `v0.1.1` goes on the commit that ships it.
- Ships through a pull request, which the user merges.
- Who can start a release: the workflow fails when the tagged commit is not
  on `main`; the `npm` environment accepts only `v*` tags; a repository
  ruleset lets only the maintainer create `v*` tags. The two settings are
  made by hand, with `gh api` output kept as proof.
- Only plain `vX.Y.Z` tags; one release at a time (a `concurrency` group
  that does not cancel the running one).
- The packed file list (`npm pack --dry-run --json`) must hold `dist/cli.mjs`
  and every template path the catalog names; the smoke runs `init --dry-run`
  for all three frameworks; pack and smoke become one reusable workflow that
  `ci.yml` (every pull request) and `release.yml` both call.
- Before approving, the maintainer compares what the run reports with what
  npmjs.com shows for the staged version: only the tarball's sha512
  integrity, in the run summary, with the rule in AGENTS.md (simplified at
  the user's word, Fury re-plan 2026-12-03).
- Recovery rules in AGENTS.md: a run that failed before staging may delete
  and re-push its tag; a staged version's tag never moves; a bad stage is
  rejected (`npm stage reject`) and may be staged again under the same
  version; a bad published version is deprecated and followed by a patch,
  never unpublished.
- `release.yml` pins every action to a commit SHA, Dependabot keeps
  `github-actions` pins current, and `pack` drops `cache: pnpm`. `ci.yml`
  keeps its tags.
- The workflow fails when the tagged version has no dated
  `## <version> — dd/mm/yyyy` heading in `CHANGELOG.md`.
- The smoke stays on Node 24 (see Later).

Facts found on 2026-12-03 (official docs):
- The trusted publisher created on 2026-12-02 must make its first successful
  publish within 2 days, so it lapses around 2026-12-04; then it is deleted
  and created again, which starts a new 2 days
  (https://docs.npmjs.com/trusted-publishers).
- npm's docs do not say whether provenance survives approving a staged
  version; the first real release shows it.
- pnpm 11 waits 1 day (`minimumReleaseAge` 1440) before it resolves a newly
  published version, and `pnpm dlx` follows it
  (https://pnpm.io/blog/releases/11.0, https://pnpm.io/cli/dlx). The README
  must say what to expect on release day.
- Environment tag policies and tag rulesets are available on a free
  account's public repository.

### B3 package-check
Every pull request proves that the package npm would get works, not only the
checkout. The pack and smoke steps of `release.yml` move into one reusable
workflow that `ci.yml` (every push and pull request) and `release.yml` both
call. A script (`scripts/`, tested in the fast suite) checks the packed file
list (`npm pack --dry-run --json`) against `dist/cli.mjs` and every file git
tracks under `templates/`, so `templates/feature/` and `ui-plain/` count too,
though neither the catalog nor `init --dry-run` reaches them. The smoke
installs the tarball in an empty folder on Ubuntu and Windows (Node 24) and
runs `moarch-web --version` and `init --dry-run` for all three frameworks.
`release.yml` cannot run on a pull request, so CI lints the workflows
(actionlint) to catch a broken call into the shared workflow. No version bump.
Done when: CI on a pull request runs the package check on Ubuntu and Windows;
the script's test shows a list without `templates/` (or one framework's
folder, or `templates/feature/`) is refused; actionlint passes on every
workflow, with `release.yml` calling the shared one.

### B4 release-guard
Only a plain version tag on a reviewed commit of `main` can stage a version,
one at a time, and the maintainer knows what to compare before approving.
A script (`scripts/release-guard.ts`, tested in the fast suite, no real tag
pushed) refuses when the tag is not a plain `vX.Y.Z`, does not match
`package.json`, points at a commit not on `main` (it fetches `main` first:
the checkout holds only the tag), or has no dated `## <version> — dd/mm/yyyy`
heading in `CHANGELOG.md`; `release.yml` runs it before anything is packed.
Releases run in one `concurrency` group that does not cancel the running one.
The run summary shows the tarball's sha512 integrity. AGENTS.md says to
approve only when npmjs.com shows the same integrity, and gets the recovery
rules (a run that failed before staging may re-push its tag; a staged
version's tag never moves; a bad stage is rejected with `npm stage reject` and
may be staged again under the same version; a bad published version is
deprecated and followed by a patch, never unpublished). `GLOSSARY.md` gets
"staged" and "published". No version bump.
Done when: the guard's tests refuse each bad case and accept a dated plain
tag on `main`; `release.yml` runs the guard first and has the concurrency
group; the integrity line is in the summary step; AGENTS.md and GLOSSARY.md
hold the rules and terms.
Ultron: the guard and the workflow, for who can stage a version and what a
tag name can reach.

### B5 release-pins
The jobs that build what ships run pinned code, and GitHub itself limits who
can start a release. Every external action in `release.yml` and the shared
pack-and-smoke workflow is pinned to a commit SHA, and Dependabot keeps those
pins current. The shared workflow's pack job drops `cache: pnpm`, which also
makes the pull-request runs a little slower. By hand, with `gh api` output
kept as proof: the `npm` environment accepts only `v*` tags, and a repository
ruleset lets only the maintainer create `v*` tags. `ci.yml`'s own jobs keep
their tags. No version bump.
Done when: a fast-suite test finds no `uses:` without a SHA in either
workflow file; `.github/dependabot.yml` covers `github-actions`; the pack job
has no cache; the `gh api` output shows both settings.

### B6 first-release
moarch-web 0.1.1 goes live on npm. `CHANGELOG.md` dates the 0.1.1 heading.
The README says that pnpm 11 waits a day before it installs a new version, so
`pnpm dlx moarch-web` may run the version before it on release day. A
`workflow_dispatch` job installs a given version from the registry with `npm`
on Ubuntu (not pnpm, whose one-day wait would fail it on release day) and
runs `init --dry-run`. Its version input reaches the shell only through
`env:`, and only after the same plain-version check as the guard. Before the
tag, the maintainer creates the trusted publisher again if the one from
2026-12-02 has lapsed. After the pull request merges, the maintainer pushes
`v0.1.1` on its commit, compares the integrity, and approves the stage.
Done when: 0.1.1 is published on npm, and
`npx moarch-web@0.1.1 init shop --framework vite --dry-run` passes on Windows
(by hand) and on Ubuntu (the registry job). Provenance is checked on
npmjs.com. If it is missing, 0.1.1 stays live, and fixing the workflow goes
on Later for 0.1.2 (user, 2026-12-03).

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
- 2026-12-03, from Stark (B2): the CLI never checks the Node version, and
  `engines` does not stop `npx` on an older Node, so users there meet an
  untested error. A runtime check is new behaviour; the release smoke stays
  on Node 24.
- 2026-12-03, from Ultron (package-check, S1, for B4): in a release run the
  smoke installs the tarball without a lockfile, so a compromised
  dependency's install script could replace the artifact `package` before
  `publish` stages it. B4's integrity line should come from the pack job
  (a `workflow_call` output that `publish` checks), and `publish` re-packs
  the extracted folder with another npm, so npmjs.com's integrity may not
  match pack's; publishing the tarball file itself keeps them identical.
- 2026-12-03, from Vision (package-check), accepted by the user: V1, AGENTS.md
  and the `package.yml` header say the package check runs on "every push and
  pull request"; `ci.yml` runs it on pull requests and pushes to `main` only.
- 2026-12-03, from Vision (package-check), accepted by the user: V2, no test
  pins the script's exit code for "wrong files" or its working in
  `REPOSITORY_ROOT` (`scripts/package-check.ts:170`, `:172`); a regression
  there would let the pack job print wrong files and still pass. Fix with an
  `exitCodeFor(result)` tested for every kind.
- 2026-12-03, from Ultron (package-check), accepted by the user: U1 (medium),
  started through a junction or symlink, `scripts/package-check.ts` and
  `scripts/upstream-watch.ts:427` skip their entry, print nothing and exit 0.
  One shared guard comparing `realpathSync(process.argv[1])` with
  `fileURLToPath(import.meta.url)` fixes both; Vision's V3 (the guard's doc
  line) goes with it.
- 2026-12-03, from Ultron (package-check), accepted by the user: U2 (low),
  `spawnRunner` mixes stderr into the output, so a Node warning makes the
  package check fail with the wrong reason. Keeping stderr apart changes
  `ProcessRunner` and `ProcessResult` (`src/processes.ts`); fits A1.
- 2026-12-03, from Ultron (package-check, S2): `ci.yml` pulls
  `docker://rhysd/actionlint:1.7.12` by tag; pin it by digest. B5 keeps
  `ci.yml`'s own jobs on tags, so no brief covers it yet.
- 2026-12-03, from Vision (package-check), accepted by the user: nits V4
  (result kinds with spaces, not kebab-case) and V5 (two comments that say
  more than is true) in `package-check/review.md`.
- 2026-12-03, from JARVIS (package-check): `scripts/upstream-watch.ts` has
  the same entry guard inline; it could use `isEntryPoint` (or the shared
  guard U1 calls for).
