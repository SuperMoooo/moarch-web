# moarch-web 0.1.0, the scaffold foundation: status

The line: Stark → JARVIS → EDITH → Ultron (when the risk needs him) → Vision → HERBIE → FRIDAY.
Each station adds a row when it finishes. The last row's Next is where the feature is.

| Date | Station | Result | Next |
| --- | --- | --- | --- |
| 2026-11-30 | Stark | spec approved (36 criteria, 18 tasks; Ultron: yes). The maintainer asked for the four moarch-py fixes in Out of scope to be made after this feature ships. | JARVIS |
| 2026-12-01 | JARVIS | built: 18 tasks; `pnpm check` 261 tests; scaffold suite passes on light, medium and heavy (Docker image left to Linux CI); AC23 amended with the user | EDITH |
| 2026-12-01 | EDITH | passed (35/36 criteria; AC18 not verified, no Docker daemon here, runs in CI); Ultron for: Origin check and forwarding, agent permissions, untrusted input (manifest, names, API description), headers and CSP, server config leaks, supply chain | Ultron |
| 2026-12-01 | Ultron | broke it: U1, U2 (high); 4 medium (U3–U6) and 11 low open, see attack-report.md | JARVIS |
| 2026-12-01 | JARVIS | fixed Ultron's findings: U1–U6 (U7–U17 left open at the user's word) | EDITH |
| 2026-12-01 | EDITH | passed (36/36 criteria; round 2, AC18 now verified on Docker Desktop; F1 (= Ultron's S1) and F2 are low findings for the user, see test-report.md); Ultron for: input reaching processes, files and generated code (`findOnPath`, naming, API description); forwarding and Origin check (U5 changed the forwarder; nginx F1, F2); headers and CSP; server config leaks; agent permissions; supply chain | Ultron |
| 2026-12-01 | Vision | not worthy: V1–V6 (out of order, at the user's request: Ultron skipped after EDITH round 2); V7–V17 should fix; see review.md | JARVIS |
| 2026-12-02 | Stark | spec amended with the user, for Vision's V1 and V6: a feature records its name only; `create feature` skips operations outside `/api/`; formatted strings get format-shaped examples; `/api/../x` under `next dev` is a 404; medium on srvx approved; the agent hook's JSDoc types accepted (lint override narrowed to that file) | JARVIS |
| 2026-12-02 | JARVIS | fixed Vision's findings: V1–V17, plus Ultron's U8, U9, U11, U13, U14, U17 and S3 (user: must + should + Ultron recs); `pnpm check` 325 tests; scaffold suite vite 21, start 41, next 41; light Docker image 18/18 on Docker Desktop | EDITH |
| 2026-12-02 | EDITH | passed (36/36 criteria; round 3: F1, F2, G2 closed; F3 low: the light-image regression tests run only on Docker Desktop, not CI); Ultron for: command line into processes and files (`disk.ts`, `update` writes); untrusted API description into code and terminal; forwarding, Origin check and caching (V5 timeouts, U8, light nginx and entrypoint); headers and CSP; server config; agent permissions; supply chain | Ultron |
| 2026-12-02 | Ultron | broke it: U18, U19, U20 (high); U21–U24 medium, U25–U27 low open; round 2, see attack-report.md | JARVIS |
| 2026-12-02 | JARVIS | fixed Ultron's findings: U18–U27 (user: highs + mediums + lows; U19 follows hey-api's `_`, user decision in spec); `pnpm check` 367 tests; scaffold next 42, vite 21, start 42; light Docker image 22/22 on Docker Desktop | EDITH |
| 2026-12-02 | EDITH | passed (36/36 criteria; round 4: F3 mostly closed by `tests/light-image-config.test.ts`; F4 low: process-starting fast tests near the 5 s timeout, one run failed); Ultron for: the U18–U27 fixes (processes and files, API description into code and terminal, forwarding and nginx paths, light image entrypoint) and the standing risk areas | Ultron |
| 2026-12-02 | Fury | the feature is about 4× the size limit, so Ultron round 3 is dropped (user). Remaining hardening moves to the initiative `docs/shield/scaffold-hardening/`: one Ultron run per area after 0.1.0 merges | Vision |
| 2026-12-02 | Fury | the user put the whole feature on `main` as the repository's first commit, without a pull request; Vision round 2 reviews that commit against the empty tree | Vision |
| 2026-12-02 | Vision | worthy (round 2; V18–V20 should-fix and Ultron's U7, U10, U12, U15, U16, S4–S8 accepted by the user, on the scaffold-hardening plan) | HERBIE |
| 2026-12-02 | HERBIE | retro: 2 upgrades applied (H1, H3 in claude-config); H6–H8 to the scaffold-hardening plan's Later list | FRIDAY |
| 2026-12-02 | FRIDAY | shipped: on `main` without a pull request (user's choice); CI green at `ecc3077` after two test-setup fixes (`9cd6bfc`, `ecc3077`); publishing on npm is brief B2 | — |
