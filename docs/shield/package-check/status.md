# Package check: status

Branch: `feature/package-check` from `main`

The line: Stark → JARVIS → EDITH → Ultron (when the risk needs him) → Vision → HERBIE → FRIDAY.
Each station adds a row when it finishes. The last row's Next is where the feature is.

| Date       | Station | Result                                                                                         | Next   |
| ---------- | ------- | ---------------------------------------------------------------------------------------------- | ------ |
| 2026-12-03 | Stark   | spec approved (8 criteria, 6 tasks; Ultron: no). Extras fail too; actionlint via pinned Docker image; runs beside `pnpm check` | JARVIS |
| 2026-12-03 | JARVIS  | built: tasks 1–6; `pnpm check` 407 tests; actionlint 1.7.12 local pass and broken-`uses:` proof in evidence; shellcheck runs first in CI | EDITH  |
| 2026-12-03 | EDITH   | passed (6/8 criteria; AC5 and AC7 owe their CI run, checked by FRIDAY); Ultron for: the publish job (`id-token: write`) staging the artifact `package.yml` uploads, and the `cache: pnpm` it now fills on `main` | Ultron |
| 2026-12-03 | Ultron  | survived; 2 open (U1 medium: entry guard skipped through a junction or symlink; U2 low: stderr mixed into the JSON); S1 (artifact swap before publish) for B4, S2 (actionlint image by tag) | Vision |
| 2026-12-03 | Vision  | worthy; V1–V5, U1, U2 accepted by the user (plan's Later); retro at the initiative's end | FRIDAY |
| 2026-12-03 | FRIDAY  | shipped | /steward |
| 2026-12-03 | FRIDAY  | CI on `main` at ba6d99f red: `npm pack --pack-destination release` fails, npm does not create the folder (the script passed, 136 files); AC7 green. Fixed in `fix/package-pack-folder` | /steward |
| 2026-12-03 | FRIDAY  | CI on PR #2 green, 10/10 jobs: AC5 (pack 136 files; smoke on Ubuntu and Windows, three frameworks) and AC7 pass; 8/8 criteria | shipped once #2 merges |
