# moarch-web 0.1.0, the scaffold foundation: test report

Date: 2026-12-02. Round 4.

Verified on: local tests on Windows 11 with Node 24.21.0 and pnpm 11. This covers the scaffold suite for all three frameworks, and the light image on Docker Desktop 29.9.2 (Linux containers, with AVG's HTTPS scanning paused). Three things were not run:

- GitHub CI;
- the Linux-only `tests/scaffold/docker.test.ts`, which needs `--network host` on a Linux host;
- the scaffold suite on Ubuntu.

The round 3 findings:

- **F1, F2 and G2** were closed in round 3. They still pass in today's Docker Desktop run (22/22) and in each generated project's `pnpm check`.
- **F3 is mostly closed.** CI could not see the light image's regression tests.
  - U27 and V8 (paths) are covered in the fast suite by `tests/nginx-paths.test.ts`, which JARVIS added.
  - EDITH added `tests/light-image-config.test.ts` to the fast suite, so CI now covers V3, V4, V17 and U17.
  - Each of 8 template mutations turned that test red.
  - What remains is under Failures.

| Command | Result |
| --- | --- |
| `pnpm check`, run 1 | exit 1. tsc, ESLint and Prettier clean. 5 failed, 362 passed. All 5 were 5000 ms timeouts (F4) |
| `pnpm test` ×2, then `pnpm check` | exit 0 each time. 367 passed |
| The 5 timed-out files ×3 | 91/91 passed on each run |
| `pnpm check`, final, with the added test | exit 0. 27 files, 384 passed, 0 failed |
| `pnpm build` | exit 0. `dist/cli.mjs` is 118.43 kB |
| `MOARCH_WEB_SCAFFOLD_FRAMEWORK=vite pnpm test:scaffold` | exit 0. 21 passed, 55 skipped (647 s) |
| `MOARCH_WEB_SCAFFOLD_FRAMEWORK=start pnpm test:scaffold` | exit 0. 42 passed, 34 skipped (552 s) |
| `MOARCH_WEB_SCAFFOLD_FRAMEWORK=next pnpm test:scaffold` | exit 0. 42 passed, 34 skipped (575 s) |
| `MOARCH_WEB_DOCKER_DESKTOP=1 vitest run --project scaffold tests/scaffold/docker-desktop.test.ts` | exit 0. 22/22 (Docker 29.9.2, 55 s) |
| `stat` inside the built light image | `755 /docker-entrypoint.d/10-check-api-url.envsh`, so U18's `COPY --chmod` holds |
| `tests/light-image-config.test.ts` ×3 | 17/17 on every run |
| Scan of `src`, `templates`, `scripts` and `tests` for `any`, `eslint-disable`, `@ts-ignore` and `@ts-expect-error` | clean. `any` appears only in comments and in the AC22 lint probe |

| Criterion | Proved by | Result |
| --- | --- | --- |
| AC1 dry run, no network | `tests/init.test.ts`: "init --dry-run (AC1)" | pass |
| AC2 check, build, e2e | scaffold `project.test.ts`: "passes check, builds with no API_URL, and passes e2e…" (vite, start, next) | pass |
| AC3 every option unticked | scaffold `unticked.test.ts`: "passes check and build (AC3)" (all three) | pass |
| AC4 renders, formatted | `tests/formatting.test.ts` (64 combinations × 3) | pass |
| AC5, AC13 no install | `tests/init.test.ts`: "init --no-install (AC5, AC13)" | pass |
| AC6 names refused | `tests/init.test.ts` (9 cases) | pass |
| AC7 existing folder | `tests/init.test.ts` (AC7) | pass |
| AC8 framework never assumed | `tests/init.test.ts` (AC8, 4 cases) | pass |
| AC9 rollback | `tests/init.test.ts` (AC9) | pass |
| AC10 manifest | scaffold `project.test.ts`: "records every catalog file's hash… (AC10)" | pass |
| AC11 registry unreachable | scaffold `doctor.test.ts` (2 cases × 3) | pass |
| AC12 git | `tests/init.test.ts` (AC12, 3 cases) | pass |
| AC14 status panel | generated `api-status-panel.test.tsx`, run by each project's `pnpm check` | pass |
| AC15 retries | generated `client.test.ts`, `tests/retry-policy.test.ts` | pass |
| AC16 error table | generated `client.test.ts` | pass |
| AC17 forwarding | scaffold `project.test.ts`: the production-server block (start, next), U25 included | pass |
| AC18 light Docker image | `docker-desktop.test.ts` 22/22; `evidence/round4-ac18-ac19-light-docker-desktop.log` | pass |
| AC19 headers | scaffold (start, next, a new nonce each time); light through Docker Desktop; the e2e CSP-violation watcher | pass |
| AC20 Origin check | scaffold `project.test.ts`: "refuses a write … 403 forbidden_origin" and "forwards a write…" | pass |
| AC21 server config | scaffold `project.test.ts` (AC21: builds with no `API_URL`, refuses to start without it, the build fails on a client import) | pass |
| AC22 lint gates | scaffold `project.test.ts`: "pnpm lint fails on $name", and the callback case (all three) | pass |
| AC23 reload guard | scaffold e2e fixtures (all three), generated `chunk-reload.test.ts` | pass |
| AC24 error pages | scaffold e2e fixtures (all three) | pass |
| AC25 create feature | scaffold "writes the orders feature…" and "shows the example order…" (all three) | pass |
| AC26 feature with no operations | scaffold "writes a page with no api/ folder…" (all three) | pass |
| AC27 refusals | `tests/create-feature.test.ts` (12 AC27 cases), `tests/feature-name-collisions.test.ts` | pass |
| AC28 hostile API text | `tests/create-feature.test.ts` (the AC28 blocks), `tests/openapi.test.ts` (`*/` is still skipped after U19) | pass |
| AC29 update | `tests/update.test.ts` (18 AC29 cases), `tests/refresh.test.ts` | pass |
| AC30 doctor | `tests/doctor.test.ts`, scaffold "--fix restores the client…" | pass |
| AC31 agent guide and editor | `tests/agent-guide.test.ts` (26), scaffold hook test | pass |
| AC32 api:check and api:pull | scaffold `project.test.ts` (2 cases × 3) | pass |
| AC33 repo check and upstream watch | `pnpm check` exit 0, `tests/upstream-watch.test.ts`. `ci.yml` was read, not run: check on Ubuntu and Windows, scaffold on three Ubuntu jobs and one Windows job | pass |
| AC34 LocalTime | generated `local-time.test.tsx` (start and next) | pass |
| AC35 path with a space and `&` | every scaffold run uses the workspace `my space & co`, on Windows | pass |
| AC36 no `any`, typed functions | `pnpm check` lint, AC22, and the scan above | pass |

## Failures

No criterion fails. Two low findings, for the user:

- **F4 (low, new): fast-suite tests that start real processes run close to Vitest's default 5000 ms timeout.**
  - The first `pnpm check` of this round failed with 5 timeouts:
    - `create-feature.test.ts`: "wraps each generated function…"
    - `init.test.ts`: "writes byte-identical files when run twice…"
    - `planted-commands-through-shims.test.ts`: "never runs a node planted in the project…"
    - `planted-commands.test.ts`: "never runs a pnpm planted in the project doctor checks"
    - `update.test.ts`: "finds a project initialised in a fresh GitHub repository up to date"
  - Every later run passed: four full runs, plus the five files three times on their own. On a quieter run, the planted-commands `doctor` test still took 4117 ms and 3680 ms.
  - The fast project in `vitest.config.ts` sets no `testTimeout`. The risk is CI's slower `windows-latest` check job going red at random.
  - To reproduce, run `pnpm check` while the machine is busy. The output is in `evidence/round4-check-run1-timeouts.log`.
- **F3 (low, what remains):** the light image's multi-address timeout (F2) and its TLS handshake are proved only against a real nginx, on Docker Desktop. CI now catches changes to their config text, but it never runs that nginx.

## Added this round

- `tests/light-image-config.test.ts` (fast suite, 17 tests):
  - the `/assets/` 404 cache rule (V3);
  - SNI, `proxy_ssl_verify`, the CA bundle and a verify depth of at least 2, in both forwarding locations (V4);
  - `proxy_next_upstream` present, never resending on `timeout` (V17);
  - the entrypoint check, run under `sh` (U17):
    - 8 refusals: no `API_URL`, ftp, a path, `; return 200 pwned`, a newline, and timeouts `0`, `000` and `1s`;
    - 4 accepted values, one showing that it exports the default of 30000.
- In `evidence/`:
  - `round4-fast-suite-test-names.txt` (384 tests, with durations);
  - `round4-check-run1-timeouts.log`;
  - `round4-scaffold-suite-vite.log`, `round4-scaffold-suite-start.log`, `round4-scaffold-suite-next.log`;
  - `round4-exit-codes.txt`;
  - `round4-ac18-ac19-light-docker-desktop.log` (with the `stat` showing mode 755);
  - `round4-f3-light-config-mutations.log`.

No coverage is collected in this repo. Product code is as EDITH found it. She restored the two templates she mutated, and `sha256sum -c` confirms both.

## Risk areas the changes touch

Ultron has not yet attacked the U18–U27 fixes. There are no commits yet, so every file counts as changed.

- **Command line into processes and files:**
  - `src/processes.ts` (U20: `childEnvironment`; `findOnPath`);
  - `src/naming.ts`, `src/file-plan.ts`, `src/disk.ts`;
  - `src/commands/{init,create-feature,update,doctor}.ts`:
    - U23 puts the manifest in the same `FilePlan`;
    - U24 reports `NotAFileError`;
    - U26 passes `doctor`'s output through `printable`;
  - `src/manifest.ts`, `src/output.ts`.
- **Untrusted API description into generated code and the terminal:**
  - `src/openapi.ts` (U19: `heyApiFunctionName` and hey-api's reserved names);
  - `src/feature.ts` (U21: camelCase twins; U22: `NAMES_IN_THE_HOOKS_FILE`);
  - `src/render.ts`, `templates/feature/`.
- **Forwarding, the Origin check and caching:**
  - shared server code: `templates/common/src/server/{request-guards,forwarding,forward-to-api,server-api}.ts.eta`;
  - browser client: `templates/common/src/lib/api/{transport,client}.ts.eta`;
  - medium: `templates/start/server.ts.eta`;
  - heavy: `templates/next/server.ts.eta` (U25: `X-Forwarded-Proto`), `templates/next/src/{proxy.ts.eta,server/forward-route.ts.eta}`;
  - light:
    - `templates/vite/nginx.conf.template.eta` (U27: the climbing-path pattern);
    - `templates/vite/docker-entrypoint.d/10-check-api-url.envsh.eta`;
    - `templates/docker/Dockerfile.eta` (U18: `--chmod=0755`).
- **Security headers and CSP:** `templates/common/src/server/security-headers.ts.eta`, the nginx template, `templates/next/next.config.ts.eta`.
- **Server config reaching the browser:** `templates/common/src/config/`.
- **Agent permissions:** `templates/ai/claude-settings.json.eta`, `templates/ai/format-edited-file.mjs.eta`, `templates/common/eslint.config.ts.eta`.
- **Supply chain:** `src/package-versions.ts`, `src/version-floors.ts`, `templates/common/pnpm-workspace.yaml.eta`, `templates/ci/ci.yml.eta`, `.github/workflows/upstream-watch.yml`, `scripts/upstream-watch.ts`.
