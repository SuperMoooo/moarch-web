# moarch-web 0.1.0, the scaffold foundation: attack report

Date: 2026-12-02. Round 2.

Areas attacked:

- **Command line into processes:** `findOnPath`, and the cmd-shims it can still land on.
- **Files written:** `disk.ts`, the manifest writes in `create feature` and `update`, a folder where a file should be, and a read-only manifest.
- **The API description into generated code:** hey-api's naming, name collisions and schema blow-up.
- **API text into the terminal.**
- **Forwarding:**
  - the medium and heavy production builds: 28 raw paths, 13 Origin cases, headers, body size and timeout;
  - `next dev`, and light's `vite` dev server;
  - the light nginx image under Docker Desktop: 14 paths.
- **The light image's entrypoint check,** with the check file at the mode a Linux checkout gives it.
- **Caching and the nonce:** pages, 404s and static files.
- **Config, agent permissions, CI workflows and pnpm settings.**

Ultron added three proof files and changed no product code. The proofs carry the `security` tag, which he declared in `vitest.config.ts` for both projects. Vitest's `strictTags` refuses a tag that is not declared. While the proofs are red, `pnpm check` fails on these 5 tests, and the other 325 pass. To run only the proofs: `pnpm exec vitest run --project fast --tags-filter security`. The round 1 proofs carry no tag yet.

| # | Severity | Finding | Where | Proof | Status |
| --- | --- | --- | --- | --- | --- |
| U18 | high | On a Linux or macOS build, the light image skips its `API_URL` check. The nginx image sources only executable `.envsh` files, and moarch-web writes `10-check-api-url.envsh` with the default mode (git records `100644`). Docker Desktop on Windows marks every file executable, which hid this. Without the check: a container given only `API_URL`, as the docs say, does not start (`API_TIMEOUT_MS` gets no default); a missing `API_URL` is not named; U17's directive injection works again (`API_URL="http://…; return 200 pwned"` makes `/api/v1/x` answer `pwned`). | `templates/docker/Dockerfile.eta:32` (`COPY` without `--chmod`); `src/file-plan.ts:181`; `templates/vite/docker-entrypoint.d/10-check-api-url.envsh.eta` | `tests/light-image-api-url-check.test.ts`: "runs in an image built from a Linux checkout, where the check file is not executable" fails. By hand: an image from EDITH's light image with only `chmod 0644` on the file | fixed (round 2 fixes), not re-attacked; Vision read each in round 2 |
| U19 | high | `create feature` imports function names the generated client does not export. hey-api adds a trailing `_` to an operation ID that is a JavaScript keyword or global (`history_`, `process_`, `eval_`), but `create feature` imports the bare name. The command exits 0 and the project fails its typecheck (TS2724). This breaks the spec's "names derived the way hey-api derives them". | `src/openapi.ts:197-206` (`heyApiFunctionName`), `:208-223` (`RESERVED_WORDS`, `isValidIdentifier`) | `tests/hey-api-renamed-functions.test.ts`: "never imports operation history/process/eval under a name the generated client does not export" (3 cases) fail | fixed (round 2 fixes), not re-attacked; Vision read each in round 2 |
| U20 | high | U1 is still open through npm's pnpm shim on Windows. When pnpm was installed with `npm install -g pnpm`, `%APPDATA%\npm\pnpm.cmd` starts `node` by its bare name, and cmd.exe looks in the project folder before PATH. So a `node.cmd` committed to a cloned repo runs as the user during `doctor`, `init` and `create feature`. Ultron's shell sets `NoDefaultCurrentDirectoryInExePath=1`, which hides this; a normal terminal does not set it. | `src/processes.ts:95-105` (the child's environment) | `tests/planted-commands-through-shims.test.ts`: "never runs a node planted in the project through a pnpm installed with npm" fails | fixed (round 2 fixes), not re-attacked; Vision read each in round 2 |
| U21 | medium | Two feature names can share one camelCase form. `orders2` and `orders-2` both become `orders2Handlers`, so the handler index imports the name twice and silently drops the second feature's handlers. Both commands exit 0, and the project fails its typecheck (TS2300). | `src/naming.ts:122-131`; `src/feature.ts:186`, `:191`; `src/file-plan.ts:265` | by hand, light | fixed (round 2 fixes), not re-attacked; Vision read each in round 2 |
| U22 | medium | The operation names `options` and `queryClient` clash with names inside the hooks file: the hook's `...options` parameter and its local `const queryClient`. The command exits 0 and the typecheck fails (TS2502, TS2349). | `src/feature.ts:57-66` (`NAMES_IN_THE_HOOKS_FILE`); `templates/feature/queries.ts.eta:56`, `:72` | by hand | fixed (round 2 fixes), not re-attacked; Vision read each in round 2 |
| U23 | medium | A failed manifest write leaves a half-written feature and a raw stack trace. With `.moarch-web.yaml` read-only, `create feature orders` crashes with `EPERM`. It leaves the feature folders, the nav link and the handler lines in place, and `features: []` in the manifest. A second run then says the feature already exists. `update editorconfig` behaves the same way. | `src/commands/create-feature.ts:153`, `src/commands/update.ts:379` (only `WriteFailedError` is caught) | by hand: `attrib +R .moarch-web.yaml`, then `create feature orders` | fixed (round 2 fixes), not re-attacked; Vision read each in round 2 |
| U24 | medium | A folder in place of an anchor file crashes `create feature` with a raw `EISDIR` stack trace. V10's `NotAFileError` is not used for anchor files. Nothing is written. | `src/commands/create-feature.ts:83`, `src/feature.ts:157-163` | by hand: a folder at `src/components/layout/nav-links.ts` | fixed (round 2 fixes), not re-attacked; Vision read each in round 2 |
| U25 | low | Heavy forwards a client's `X-Forwarded-Proto`, and Next builds `request.url` from it. Under `next dev`, a client's `X-Forwarded-For` reaches the API without the caller's address appended. | `templates/common/src/server/forward-to-api.ts.eta:59-60`; `templates/next/src/server/forward-route.ts.eta:35` | curl against a stub: `proto=https` on heavy, `http` on medium; `next dev` sent `xff=6.6.6.6` | fixed (round 2 fixes), not re-attacked; Vision read each in round 2 |
| U26 | low | `doctor` echoes terminal escape codes that come from a cloned lockfile version or `packageManager` value (for example an OSC 52 clipboard write, then a screen clear). | `src/doctor.ts:185` (`pinnedPnpm`), `:217` (`vulnerable.resolved`) | `od -c` of `doctor`'s output | fixed (round 2 fixes), not re-attacked; Vision read each in round 2 |
| U27 | low | Light's nginx refuses API paths that medium, heavy and the dev servers forward. Any `%2F`, `%2E` or `%5C` in an API path gets 400, for example `/api/v1/files/a%2Fb`. | `templates/vite/nginx.conf.template.eta:19`, `:23` | raw probe of the light image under Docker Desktop: 400 on light, 200 on medium and heavy | fixed (round 2 fixes), not re-attacked; Vision read each in round 2 |
| U1 | high | A `git.cmd` or `pnpm.cmd` planted in the project ran in place of the real tool. | `src/processes.ts` | `tests/planted-commands.test.ts` passes | fixed (round 1); bypassed through npm's shim, see U20 |
| U2 | high | `create feature index` overwrote the handler index with an import of itself. | `src/naming.ts`, `src/feature.ts` | `tests/feature-name-collisions.test.ts` passes | fixed (round 1) |
| U3 | medium | A self-referencing schema made the example answer grow exponentially. | `src/openapi.ts` | tests pass. By hand: 12 required self-references gave 1.5 kB; a 15-deep chain gave 8.8 kB; both in ≤2 ms | fixed (round 1) |
| U4 | medium | Colliding function names produced duplicate imports. | `src/openapi.ts` | tests pass. Related new gaps: U21, U22 | fixed (round 1) |
| U5 | medium | Heavy always forwarded `X-Forwarded-Host: localhost:3000`. | heavy server | the stub saw the real `Host` | fixed (round 1) |
| U6 | medium | A missing anchor file crashed `create feature` with a stack trace. | `src/commands/create-feature.ts` | tests pass. A folder in the file's place still crashes: U24 | fixed (round 1) |
| U7 | low | Some heavy responses carry no security headers: the 308 for `/api//v1/x`, and 405 for DELETE `/health/ready`. | heavy `server.ts` | by hand with curl | accepted by the user (2026-12-02); carried into A5 of scaffold-hardening |
| U8 | low | Medium's rendered pages had no `Cache-Control`, so a shared cache could reuse a nonce. | medium SSR responses | medium sends `private, no-store` on pages and 404s; heavy sends Next's `private, no-cache, no-store` | fixed (round 2) |
| U9 | low | Manifest text reached the terminal raw. | `src/manifest.ts` | test passes. `doctor` still echoes other project text: U26 | fixed (round 2) |
| U10 | low | Writes follow symlinks and junctions out of the project. | `src/file-plan.ts` `writePlan` | by reading: still no `lstat` | accepted by the user (2026-12-02); carried into A1 of scaffold-hardening |
| U11 | low | `doctor` missed vulnerable Next canaries. | `src/version-floors.ts` | test passes | fixed (round 2) |
| U12 | low | Light's dev proxy forwards a chunked body over 10 MB. | `templates/vite/src/server/dev-forwarding.ts.eta` | by hand: an 11 MB chunked POST reached the stub | accepted by the user (2026-12-02); carried into A5 of scaffold-hardening |
| U13 | low | `Bash(pnpm test *)` let an agent pass any flag without a prompt. | `templates/ai/claude-settings.json.eta` | the rule is gone. What remains is S4 | fixed (round 2) |
| U14 | low | A Start server function with the default GET method could be called cross-site. | generated `docs/SECURITY.md` | documented at `docs/SECURITY.md:67-70` | fixed (round 2, in the docs) |
| U15 | low | Heavy answers an absolute-form request line with a 308 to the host inside it. | heavy `server.ts` | by hand: `GET http://evil.example/x` gets 308 to `http://evil.example/x` | accepted by the user (2026-12-02); carried into A5 of scaffold-hardening |
| U16 | low | The browser client's `toUrl` resolves `//evil.example/x` off-origin. CSP blocks it. | `templates/common/src/lib/api/client.ts.eta:49-50` | by reading: unchanged | accepted by the user (2026-12-02); carried into A6 of scaffold-hardening |
| U17 | low | Light's container check accepted directives in `API_URL`, and `API_TIMEOUT_MS=0`. | `templates/vite/docker-entrypoint.d/10-check-api-url.envsh.eta` | refused on an image built on Windows | fixed (round 2) on Windows builds only; comes back on Linux and macOS, see U18 |

## Suspected, not proved

- **S4** (accepted by the user, 2026-12-02; carried into A6) **allowed commands run files the agent may edit.**
  - `Bash(pnpm test)`, `pnpm build` and `pnpm check` run test files, the Vite or Next config and `package.json` scripts, all of which the agent may edit.
  - So a prompt-injected agent with edits auto-accepted could read `.env.local` without a prompt. `Read()` deny rules do not cover subprocesses.
  - Proof needs a Claude Code session in acceptEdits mode.
  - Fix direction: Claude Code's sandbox with a filesystem read deny, or say so in the generated docs.
- **S5** (accepted by the user, 2026-12-02; carried into the scaffold-hardening plan's Later list) **the upstream watch token is still reachable.**
  - S3's `persist-credentials: false` is in place.
  - The `pnpm dlx` initializers run in a step that can write to `$GITHUB_PATH` and `$GITHUB_ENV`. The next step has `GH_TOKEN` (`issues: write`) and runs `gh`.
  - Proof needs a CI run with a compromised initializer.
  - Fix direction: run the watch in a job without the issues permission, and open the issue from a second job that reads the report as an artifact.
- **S6** (accepted by the user, 2026-12-02; carried into A5) **paths an API might resolve differently.**
  - `/api/..;/x` and `/api/%252e%252e/x` reach the API as written, on all three frameworks.
  - FastAPI reads them literally. A Java API (path parameters), or one that decodes twice, could resolve them out of `/api/`.
  - Proof needs such an API.
- **S7** (accepted by the user, 2026-12-02; carried into A4) **light's nginx resolves `API_URL`'s host once, at start.** `proxy_pass` has a literal host and no `resolver`, so an API whose address changes gets 502 until the container restarts. This is documented nginx behaviour; proof needs a DNS change.
- **S8** (accepted by the user, 2026-12-02; carried into none (the spec's approved exception)) **light's CSP allows any same-origin script.**
  - `script-src 'self'` allows scripts from any same-origin path, `/api/…` answers included. Medium and heavy are protected by `'strict-dynamic'`.
  - Proof needs a markup injection plus an API endpoint that serves attacker-controlled JavaScript.
- **Note:** `doctor` without `--fix` runs `pnpm api:check`, which is the project's own script. So `doctor` in an untrusted clone runs that clone's code by design. This limits what U20 adds for `doctor`, but not for `init` or `create feature`.

## Tried and held

- **Forwarding paths on the medium and heavy production builds:** 28 raw paths, among them:
  - `..`, `%2e%2e`, `..%2f`, `.%2e`, `%5c` and `%00`;
  - `%c0%ae` and `%u002e`;
  - `/health/ready/../../api/x`, `/health/ready/` and `/health/readyx`;
  - `//api`, `/API/` and `/api%2f`;
  - `@evil.example`, `#frag`, and a CRLF in the query (re-encoded).

  Every climbing path got 400 with the security headers. Nothing outside `/api/` or `/health/ready` reached the stub.
- **Light nginx:** climbing paths get 400. `/%61pi` and `//api` are forwarded harmlessly. A missing asset gets 404, and `/assets/../index.html` serves the app.
- **Origin check, medium and heavy:**
  - These were refused with 403, and nothing was forwarded: an evil Origin, no Origin, `null`, two Origin headers, `X-Forwarded-Host: evil.example`, PATCH and PURGE (heavy answers PURGE with 400).
  - A lowercase method gets 400 from Node.
  - `next dev` refuses a cross-site POST with 403.
- **Request headers:**
  - `Cookie`, `Authorization`, `X-Evil`, `X-Real-IP` and `Forwarded` are dropped.
  - A request ID of `../../etc` is replaced.
  - `X-Forwarded-For` gets the caller's address appended in production and on light's dev server.
- **API response headers:** `Set-Cookie` is stripped, and the API's CSP is replaced by the app's.
- **Body and timeout:**
  - An 11 MB body, chunked or declared, gets 413 on both servers.
  - A slow API gets 504 in 2.01 s and 2.02 s, with `API_TIMEOUT_MS=2000`.
- **Caching and the nonce:**
  - Every script carries the nonce (9 on medium, 17 on heavy), and it differs per response.
  - Pages and 404s are kept out of shared caches.
  - Static files on both servers carry the security headers.
- **Config:** Zod accepts only an http(s) `API_URL` and `APP_ORIGIN`, and `APP_ORIGIN` is reduced to an origin.
- **Templates:** no inline scripts, `innerHTML` or `eval`. The agent hook starts Node with an argument array.
- **Next's image optimizer:** `/_next/image?url=/api/…` gets 400.
- **Supply chain:** the generated `pnpm-workspace.yaml` keeps `minimumReleaseAge: 1440`, `strictDepBuilds: true`, and lefthook's build script denied.
- **S1 and S2 from round 1:** fixed by V3 and V4. EDITH's Docker Desktop run proves both; Ultron did not re-run them.
