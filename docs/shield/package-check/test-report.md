# Package check: test report

Date: 2026-12-03. Round 1.
Verified on: local Windows 11, Node 24.21.0, pnpm 11.29.0. CI (the Ubuntu
pack job, the Windows and Ubuntu smoke, the actionlint job) not run: the
branch is not pushed yet.

| Command | Result |
|---|---|
| `pnpm check` | typecheck, ESLint, Prettier clean; 29 files, 410 tests passed |
| `pnpm build` | build complete; `dist/` holds only `cli.mjs` |
| `node scripts/package-check.ts` (from `C:\`, from `scripts\`) | "The package holds the expected 136 files.", exit 0 |
| `pnpm vitest run --project fast tests/package-check.test.ts` ×3 | 23 passed, 3 of 3 runs |
| `package.yml`'s smoke script, locally in Git Bash | version 0.1.1 = 0.1.1; `init --dry-run` vite, start, next exit 0 |

| Criterion | Proved by | Result |
|---|---|---|
| AC1 complete package passes | `tests/package-check.test.ts`: "finds no problem when the package holds exactly the expected files", "expects exactly dist/cli.mjs, package.json, README.md, CHANGELOG.md and LICENSE besides the templates"; `evidence/ac1-script-windows-real-run.txt` | pass on Windows; Ubuntu pack job owed to CI |
| AC2 missing files named | "names every template when the package has no templates/", "…one framework's folder is missing", "names templates/feature/…", "names dist/cli.mjs…"; `evidence/ac2-script-real-run-feature-missing.txt` | pass |
| AC3 extra files named | "names an untracked file under templates/", "names a second file in dist/"; AC1 evidence | pass |
| AC4 failed listings, import runs nothing | the six `checkPackage` failure tests; "starts nothing and prints nothing when another script imports the module" | pass |
| AC5 package check on the PR | `ci.yml` and `package.yml` read; `evidence/ac5-smoke-local-windows.txt` | owed to CI on the pull request |
| AC6 release.yml shape | read: `verify` → `package` (`uses: package.yml`) → `publish` (`needs: package`, downloads `package`) | pass by reading |
| AC7 actionlint | `ci.yml` pins `docker://rhysd/actionlint:1.7.12` (tag exists); `evidence/actionlint-pass.txt`, `evidence/actionlint-broken-uses.txt` from the build | local proof from the build, not re-run by EDITH (no binary or Docker here); CI job owed |
| AC8 AGENTS.md, no bump | AGENTS.md diff; `git diff main --exit-code -- package.json CHANGELOG.md` exit 0 | pass |

## Failures

None. AC5 and AC7's CI runs are owed to the pull request; FRIDAY reads them
after the push, as for steady-check.

## Added this round

- `tests/package-check.test.ts`, describe "the package check against the
  spec": "expects exactly dist/cli.mjs, package.json, README.md, CHANGELOG.md
  and LICENSE besides the templates" (AC1); "run directly from another
  folder, exits 1 and prints the reason when npm cannot run" (AC1); "starts
  nothing and prints nothing when another script imports the module" (AC4:
  the guard could be deleted with every earlier test green).
- `evidence/ac1-script-windows-real-run.txt` (AC1, AC3)
- `evidence/ac2-script-real-run-feature-missing.txt` (AC2)
- `evidence/ac5-smoke-local-windows.txt` (AC5, local)

## Risk areas the changes touch

- Permissions: `.github/workflows/release.yml`'s publish job holds
  `id-token: write` under `environment: npm`, and now stages a tarball
  uploaded by `.github/workflows/package.yml` across the `workflow_call`
  boundary; `package.yml` keeps `cache: pnpm`, now also filled on every push
  to `main` and restored by a release (accepted until B5).
- User data, payments, outside input: none.
