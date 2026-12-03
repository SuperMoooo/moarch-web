# Package check: attack report

Date: 2026-12-03. Round 1.
Areas attacked: permissions across `workflow_call` (`release.yml` publish with
`id-token: write`, the artifact `package` handed from `package.yml`);
`cache: pnpm` in the pack job; `scripts/package-check.ts` (entry guard,
parsing, fail-open paths, printed output); the smoke `run:` script.

| # | Severity | Finding | Where | Proof | Status |
|---|---|---|---|---|---|
| U1 | medium | Started through a directory junction or symlink, the script runs nothing, prints nothing and exits 0, even with a wrong package: `isEntryPoint` compares the real path in `import.meta.url` with `process.argv[1]` as typed. CI (relative path, POSIX `getcwd`) is safe; a local Windows run through a junction, symlink or folder-mounted Dev Drive is not. Same guard inline in `scripts/upstream-watch.ts:427`. | `scripts/package-check.ts:164-170` | by hand on Windows: `node scripts/package-check.ts` inside a junction to the repository, with a stray template, exit 0 and no output; in the repository itself, exit 1 | accepted by the user |
| U2 | low | A warning Node itself writes to stderr (e.g. a stale `NODE_EXTRA_CA_CERTS`) is mixed into npm's JSON by `spawnRunner`, so the check fails closed with the wrong reason ("not the JSON file list") and prints ~700 lines; `--loglevel=error` silences only npm. A stderr line from `git ls-files` with exit 0 would become a bogus "missing" path. | `src/processes.ts:136-137`, `scripts/package-check.ts:70-76,94-100` | by hand: `NODE_EXTRA_CA_CERTS=C:/nonexistent/ca.pem node scripts/package-check.ts` exit 1 with the warning above the JSON | accepted by the user |

## Suspected, not proved

- **S1** (already true on `main`; B3 keeps it): in a release run the smoke
  job installs the tarball without a lockfile, so a newly compromised
  dependency's install script could read the runner's `ACTIONS_RUNTIME_TOKEN`
  and replace the artifact `package` before `publish` downloads and stages
  it; the maintainer's 2FA approval would be the only gate left. Proof needs
  a throwaway GitHub repository and a tag run. Fix direction: the pack job
  computes the tarball's sha512 before any unlocked code runs, passes it out
  as a `workflow_call` output, and `publish` refuses a tarball that does not
  match; `npm install --ignore-scripts` in the smoke. For B4: the integrity
  line should come from pack, and `publish` re-packs the extracted folder
  with another npm, so its bytes (and npmjs.com's integrity) may differ from
  pack's; publishing the tarball file itself keeps them identical.
- **S2**: `docker://rhysd/actionlint:1.7.12` is pulled by a tag that can be
  re-pushed; a container action gets the runtime token and could write cache
  entries in `main`'s scope that a release's pack restores through
  `cache: pnpm`. Proof needs a test repository and a malicious image. Fix
  direction: pin the image by digest (`:1.7.12@sha256:…`); B5's removal of
  the pack cache closes the restore side.

## Tried and held

- Permissions: neither `package` call sets `permissions:`, so both inherit
  `contents: read`, which `package.yml` also declares; no
  `secrets: inherit`; only `publish` holds `id-token: write`, at job level; a
  pull request that edits `package.yml` to ask for more is capped by the
  caller.
- Artifact handoff: `download-artifact@v4` without `run-id` reads only the
  current run; v4 names are unique per run, so an earlier upload of
  `package` makes pack fail rather than swap it; `publish` needs `package`
  needs `verify`, and a failed smoke leg (with `fail-fast: false`) still
  skips `publish`.
- Cache (reasoned): setup-node's key is the same for `ci.yml`'s `check` and
  for pack, and `main`'s entry was already filled by `check` before B3, with
  no restore keys; pull-request caches are scoped to `refs/pull/N/merge` and
  never restored by `main` or a tag.
- Expression injection: no `${{ }}` in any `run:`; `GITHUB_REF_NAME` read
  from the environment; `$framework` quoted; matrix values constant.
- shellcheck (reasoned with actionlint 1.7.12 and a recording stand-in):
  actionlint prepends `set -eo pipefail`, so `mkdir try && cd try` raises no
  SC2164; no other rule fires by reading. Real shellcheck not run.
- The script fails closed on every listing failure (non-zero exit, non-JSON,
  no `files`, empty lists, no tracked templates); `-z` handles unusual names;
  other errors are rethrown and exit 1.
- Printed paths: injecting a workflow command needs a committed file name,
  and a pull-request author can edit the workflows directly anyway.
- Smoke: `npx` uses the locally installed package, no registry fallback; the
  tag → tarball version link holds through `verify` (same `github.sha`).
- Fast suite: `tests/package-check.test.ts` 23 of 23.

## For Vision (not security)

- AGENTS.md and the `package.yml` header say "every push and pull request",
  but `ci.yml` runs on pushes to `main` only (and on pull requests).
