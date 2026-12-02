# moarch-web 0.1.0, the scaffold foundation: build notes

Branch: `feature/scaffold-foundation` (the repo was `git init`ed by JARVIS; `main` has no commits yet, so FRIDAY must create `main` before opening a pull request)
Test command: `pnpm test` (fast) · `pnpm test:scaffold` (scaffold suite)
Analyzer command: `pnpm check` (typecheck, lint, format check, fast suite)

pnpm is not on PATH on this machine: `corepack pnpm …` works, or put corepack's shim on PATH
(`corepack enable --install-directory <dir> pnpm`).

## Tasks

- [x] 1. Repo skeleton: `package.json` (bin, 0.1.0, packageManager pnpm@11.29.0), strict `tsconfig.json`,
      `eslint.config.ts`, `.prettierrc`, `vitest.config.ts` (projects `fast` and `scaffold`),
      `tsdown.config.ts`, `src/cli.ts` + `src/main.ts` (`--version`, `--help`), `.github/workflows/ci.yml`,
      `AGENTS.md`, `CLAUDE.md`, `README.md` (stub), `CHANGELOG.md`, `LICENSE`; `tests/cli.test.ts`.
- [x] 2. Names and options: `src/naming.ts`, `src/options.ts`; `tests/naming.test.ts`, `tests/options.test.ts`.
- [x] 3. File plan and rendering: `src/render.ts` (Eta, auto-escape off, missing variable throws through a
      Proxy, `stringLiteral` = `it.literal`), `src/file-plan.ts` (conflicts, identical, README kept,
      `.gitignore` merged, write with rollback, anchors), `src/processes.ts` (cross-spawn 8, named export);
      `tests/render.test.ts`, `tests/file-plan.test.ts`, `tests/processes.test.ts` (incl. a `.cmd` shim with `&`).
- [x] 4. `src/package-versions.ts`, `src/version-floors.ts`; `tests/version-floors.test.ts`.
- [x] 11. Catalog and manifest: `src/catalog.ts`, `src/scaffold.ts`, `src/manifest.ts` (sorted, one per line,
      hashes of LF-normalised content, refuses an untrustworthy manifest); `tests/scaffold.test.ts`,
      `tests/manifest.test.ts`.
- [x] 12. `init`: `src/commands/init.ts`, `src/commands/project-steps.ts` (setup steps, git place, failure
      messages; shared with `doctor --fix`), `src/terminal.ts` (clack wizard), `src/cli.ts` wired, `src/main.ts`;
      `tests/init.test.ts` (AC1, AC5–AC9, AC11 message, AC12, AC13), `tests/cli.test.ts`, `tests/fakes.ts`.
      A real `init demo2 --framework vite --all` in a folder named `real runs & co` installed, generated,
      installed the hooks and formatted; its `pnpm check` passed.
- [x] 5–10. Templates, **all three frameworks written and proven** on a generated project (all options ticked):
      - **light**: `pnpm check` (72 tests), `pnpm build`, `pnpm e2e` (zero CSP violations); dev forwarding by hand.
      - **medium**: `pnpm check` (104 tests), `pnpm build`, `pnpm e2e`; the production `server.ts` probed against
        two stub APIs for every AC17/AC19/AC20/AC21 case (paths 400, headers dropped, XFF appended, 413 declared and
        chunked, 502, 504, second stub without rebuild, Origin 403 ×3, XFH ignored, nonce differs, headers on `/`,
        404, static asset and forwarded answer, missing `/assets/x.js` 404, server refuses to start without
        `API_URL`/`APP_ORIGIN`, build needs neither, no server config in the browser bundle). Dev server checked in
        Chromium (hydrates, no CSP errors).
      - **heavy**: the same: `pnpm check` (113 tests), `pnpm build`, `pnpm e2e`, every probe above, `next dev` in
        Chromium.
      - Probes: scratchpad `probe-prod.sh` against `stub-api.mjs` on 8790/8791 (see "How to iterate").
- [x] 13. `create feature`: `src/openapi.ts` (validity, tags, hey-api 0.99's naming ported and checked against
      names hey-api itself produced, listable GETs, example answers), `src/feature.ts` (pure plan),
      `src/commands/create-feature.ts`, `templates/feature/`; `tests/openapi.test.ts`,
      `tests/create-feature.test.ts` (AC25–AC28 at the fast level; AC28 scans every token for the hostile
      marker), `tests/fixtures/orders-api.ts`. Real runs on all three frameworks: `init --all`, `create feature
      orders` and `reports`, then `pnpm check` and `pnpm build` pass (115 tests on medium and heavy).
- [x] 14. `update`: `src/refresh.ts` (pure classification), `src/commands/update.ts`, `src/project-prettier.ts`
      (the project's own Prettier), `src/text-diff.ts` (`--diff`); `tests/refresh.test.ts` (every table row),
      `tests/update.test.ts` (AC29 on an `init`ed fixture linked to moarch-web's own Prettier and Tailwind plugin,
      plus one run through real Node). Real `update` on the three installed projects: "Everything generated is up
      to date".
- [x] 15. `doctor [--fix]`: `src/doctor.ts` (pure findings), `src/commands/doctor.ts` (facts from disk, lockfile,
      `pnpm --version`, `pnpm api:check`; repairs, re-records untouched files, checks again); `tests/doctor.test.ts`
      (every row of the table), `tests/doctor-command.test.ts` (`--fix` with a simulated install). Real run: the
      project whose `init` hit EPERM was repaired by `doctor --fix`, then `doctor` found nothing and its
      `pnpm check` passed (AC11's path).
- [x] AC4: `tests/formatting.test.ts` checks every distinct rendered file of all 64 combinations on each framework
      with the pinned Prettier and Tailwind plugin and the project's own config. It caught the plain UI kit's
      unsorted classes (a project without shadcn/ui failed its own `format:check`); fixed, and an all-unticked light
      project then passed `pnpm check` and `pnpm build` for real (AC3 on light).
- [x] 16. The scaffold suite, `tests/scaffold/`:
      - `support.ts`: the CLI, a workspace whose path holds a space and an `&`, and a clean
        environment for every process. Also a stub API, the production server, and a timed run.
      - `probes.ts`: raw HTTP requests, so `/api/../x` is sent as written, and the AC19 header
        check.
      - `fixtures.ts`: the AC23/AC24 browser fixtures, a second route linked at `// moarch:nav` and
        a route whose API call fails.
      - `project.test.ts`: `init --all`, then AC10, the AC31 hook, AC32, AC22 (seven failing cases
        and one passing case), and AC2 (check, build with no `.env`, e2e with the fixtures). On
        medium and heavy, it then covers AC17, AC19, AC20 and AC21 against stub APIs. Last come
        AC25 and AC26.
      - `unticked.test.ts`: AC3.
      - `doctor.test.ts`: AC11 with the registry unreachable, and AC30's `--fix`.
      - `docker.test.ts`: AC18 and light's AC19, on Linux.
      - CI installs Chromium's system libraries only; each project installs its own browser.
      - Run on this machine (Windows), 2026-12-01: light 20 passed (Docker and the server probes are
        not light's on Windows), medium 38 passed, heavy 38 passed. Not run here: `docker.test.ts`
        (Linux CI only; Docker's daemon is not running here).
- [x] 17. The upstream watch:
      - `scripts/upstream-watch.ts` runs create-vite, TanStack's CLI (router-only and Start) and
        create-next-app, and fetches shadcn/ui's registry.
      - It normalises `package.json` to its scripts and dependency majors, compares the result
        with `upstream/`, and prints a Markdown report. Exit 1 means upstream moved; exit 2
        means the watch failed. `--update` takes a new snapshot.
      - `upstream/` was taken on 2026-12-01: create-vite 9.4.0, @tanstack/cli 0.72.16,
        create-next-app 16.4.6, shadcn 4.23.1.
      - `.github/workflows/upstream-watch.yml` runs weekly and by hand, and opens one issue (or
        comments on the open one).
      - `tests/upstream-watch.test.ts` covers AC33's three points, plus added and removed files,
        the major-only `package.json`, `--update`, the report, and a snapshot for every watched
        file.
- [x] 18. The repo's own guide: `.agents/skills/{add-template,try-scaffold,make-readable,explain}/SKILL.md`
      with `.claude/skills/` pointers, and the full `README.md`: install, commands, the frameworks table,
      and what it generates.

### How to iterate on templates

The scratch helpers live in the session scratchpad (`<scratchpad>/tools/`), not the repo (ESLint would lint
them there):

- `node <scratchpad>/tools/regen.ts <folder> <vite|start|next> [none]` renders a project over an existing
  folder (keeps `node_modules`), so a generated project can be re-checked after a template edit.
- `node <scratchpad>/tools/sync-format.ts <folder> <framework> [none]` compares each rendered file with
  Prettier's output: templates without Eta tags are rewritten to match; the rest are printed as diffs.
- `node <scratchpad>/tools/fmt-tables.ts <templates…>` pads static Markdown tables inside templates.

Markdown tables whose rows depend on options cannot have one padding for every combination: use lists.

## Decisions made while building

- **pnpm 11, not 12.** pnpm 12 (the newest) is a rewrite with a new permissions/skills model; the spec's
  `allowBuilds`, `strictDepBuilds` and `minimumReleaseAge` are pnpm 11's. Pinned `pnpm@11.29.0` for the repo
  and generated projects.
- **TypeScript `~6.0.3`, not 7.** typescript-eslint 8.74 supports TypeScript `>=4.8.4 <6.1.0`.
- **lefthook's install script is denied** (`allowBuilds: { lefthook: false }`): it would install hooks into an
  outer repository, which the spec forbids; `init` runs `lefthook install` itself.
- **MSW 3** renamed `onUnhandledRequest` to `onUnhandledFrame`.
- **hey-api 0.99**: `runtimeConfigPath` is relative to the project root
  (`./src/lib/api/hey-api-config`); `defineConfig` returns a promise, awaited in `scripts/check-api-client.ts`.
  The generated client calls our `apiFetch`, so IDs, retries and timeouts are one policy; `callSdk` maps its
  `{data, error, response}` to `ApiError`.
- **Tests never use generated function names**, so an API that renames operations cannot break them.
- **Feature boundaries and direction-neutral classes are enforced without plugins**: a small local ESLint rule
  (`project/feature-boundaries`) and `no-restricted-syntax` selectors.
- **The `.claude/hooks/format-edited-file.mjs` hook is JSDoc-typed and checked by `tsc` (`checkJs`)**; ESLint's
  `explicit-function-return-type` is off for that one file only, since JavaScript cannot write a return type.
  *(Approved by the user, 2026-12-02, after Vision's V6: the override was `**/*.mjs` and is now the hook's
  path, so any other `.mjs` keeps the rule. In the spec's Decisions.)*
- **Light's nginx needs `API_URL` to be an origin** (no path): nginx appends the request path. The entrypoint
  check (`docker-entrypoint.d/10-check-api-url.envsh`, sourced so it can export defaults) refuses a path.
- **Design tokens use shadcn/ui's role names** (`bg-card`, `text-muted-foreground`, …) in OKLCH, so both kits
  share one palette. `lucide-react` and `tw-animate-css` are left out: none of the vendored components use them.
- **Medium's production server is our own `server.ts` on `srvx`** (stable 1.0.8, already a Start dependency),
  because Start's Node adapter, Nitro 3, is still a release candidate. Recorded in the spec's Decisions. *(Approved by the user, 2026-12-02, after Vision's V1; in the spec.)*
  It serves `dist/client` (security headers on every file, `/assets/*` immutable, a missing asset a plain 404)
  and hands the rest to `dist/server/server.js`
  ([srvx static](https://srvx.h3.dev/guide/plugins), [Start server entry](https://tanstack.com/start/latest/docs/framework/react/server-entry-point)).
- **Heavy runs on its own `server.ts` through Next's custom-server API, not standalone** (asked the user,
  2026-12-01; in the spec's Decisions). Next fills `X-Forwarded-For` with the socket address only when the
  client sent none, so standalone would let a client hide its address from the API's rate limit
  ([custom server](https://nextjs.org/docs/app/guides/custom-server)). `server.ts` passes the build's
  `deploymentId` (from `.next/required-server-files.json`) back as `NEXT_DEPLOYMENT_ID`, since
  `next.config.ts` is evaluated again at start and its fallbacks (git, time) could differ in a container
  ([deploymentId](https://nextjs.org/docs/app/api-reference/config/next-config-js/deploymentId)).
- **Heavy's forwarding routes are outside `src/proxy.ts`'s matcher** and run the same chain themselves
  (`src/server/forward-route.ts`). With a proxy in front, Next buffers request bodies and silently truncates
  them ([proxyClientMaxBodySize](https://nextjs.org/docs/app/api-reference/config/next-config-js/proxyClientMaxBodySize)):
  an 11 MB chunked upload reached the stub cut to ~10 MB with a 200. Out of the proxy, it streams and gets 413.
- **`/api/../x` is refused from the raw path** (`isRefusedForwardPath` in `forwarding.ts`): servers resolve
  `..` before routing, which turned it into the not-found page (404) instead of the spec's 400. Medium checks
  it in `server.ts` and a dev-server plugin; heavy in `server.ts` only. **Under `next dev` it is still a 404
  page** (nothing reaches the API; Next offers no hook before it resolves the path in dev). *(Approved by the user, 2026-12-02, after Vision's V1; in the spec.)*
- **Start's route generator**: `tsr generate` alone drops the `Register` footer Start's build adds to
  `routeTree.gen.ts`, so `pnpm routes` would break the types. Medium gets a `tsr.config.json` with the same
  footer; both now write identical files.
- **Start's CSRF warning** is turned off in the Vite plugin (`serverFns.disableCsrfMiddlewareWarning`): the
  Origin check refuses every cross-origin write, server functions included.
- **`src/start.ts` loads in the browser too**, so the middleware file carries no `server-only` marker; Start
  strips each `.server()` body there. The production client bundle was grepped: no server config in it.
- **The forwarder's unit test forwards to a real local server**, which MSW lets through explicitly
  (`passthrough()` for `127.0.0.1`): only a real socket shows a body streamed and cut off at 10 MB.
- **`server-only` resolves to its empty module in heavy's Vitest config**: it throws outside a React server
  bundle, which a test never is; `pnpm build` is what proves the guard.
- **The server config reads production mode from the environment it is given**, and both `server.ts` files set
  `NODE_ENV=production` first: under `pnpm start` the un-bundled config and the bundle otherwise disagreed on
  whether `APP_ORIGIN` is required.
- **The status panel, error pages, reload guard and `LocalTime` are shared by all three frameworks**; the reload
  guard and e2e chunk-abort/thrown-error cases (AC23, AC24) need a second route and a throwing route, which
  the scaffold suite adds to the generated project as fixtures rather than shipping them.
- **`create feature` only takes operations under `/api/`**; others are skipped with a warning. The browser
  reaches the API only through the app's `/api/…` (ADR 0006), so a hook for `/orders` could never answer. *(Approved by the user, 2026-12-02, after Vision's V1; in the spec.)*
- **Example answers fill formatted strings with a value of that format** (`date-time` →
  `2026-01-01T00:00:00Z`, `uuid`, `email`, `uri`, …), beyond the spec's `"example"`: the generated client
  checks answers against the schema with Zod, so `"example"` in a date-time field would fail the page's test. *(Approved by the user, 2026-12-02, after Vision's V1; in the spec.)*
- **The manifest records a feature's name, not its files' hashes.** `update` never refreshes feature files,
  and a hashed path outside the catalog would show up in `update` as "no longer generated". *(Approved by the user, 2026-12-02, after Vision's V1; in the spec.)*
- **A feature's hooks type their error as `ApiError`**: `callSdk` only ever rejects with one, and naming it
  is also what keeps `UseQueryResult<unknown>` (an operation with no typed answer) past the lint.
- **The API description never reaches a comment**, not even escaped: hook doc comments name only the
  generated function, an identifier checked to be one.
- **`create feature` prints untrusted text with control characters replaced**, so a path in an API
  description cannot send escape codes to the terminal.
- **`update` loads the project's Prettier from either export shape.** Node imports Prettier's CommonJS entry
  with its functions on `default`; Vitest's loader exposes them directly, so the fast suite passed while the
  real CLI failed. A test now runs `update` through real Node.
- **`update` exits 1 while any file needs review, even after `--force <name>`** wrote the named one (the
  spec's "still exits 1 while any needs review"), and when `update <name>` asked to add a file whose path is
  taken.
- **A retired file's hash is dropped from the manifest once the owner deletes it**; until then `update` lists it.
- **AC23's offline case is proved by the project's unit test, not e2e.** I asked the user on
  2026-12-01, and the answer is in the spec's Decisions. In a real browser, TanStack Router's
  `lazyRouteComponent` (1.170.46) reloads the page once by itself, in render, whether or not the
  browser is online. Next falls back to a full browser navigation when it cannot fetch the next
  page's data. Either way, the tab lands on the browser's offline page before the guard runs.
  The generated `docs/ARCHITECTURE.md` now says so.
  ([lazyRouteComponent](https://tanstack.com/router/latest/docs/framework/react/api/router/lazyRouteComponentFunction))
- **AC23's e2e follows the link again on Next.** TanStack's reload lands on the route that
  failed, so its code is asked for again. Next's reload lands on the page the link was on.
- **The AC23 fixture route is not exported.** TanStack's router plugin moves a route's component
  into its own file only when the route file does not export it. Exported, the second page was
  bundled into the main file and no code request was ever made
  ([automatic code splitting](https://tanstack.com/router/latest/docs/framework/react/guide/automatic-code-splitting)).
- **The fixture blocks Next's link prefetches**, so the route's code is requested when the link
  is followed.
- **The scaffold suite gives every process a clean environment.** Vitest sets `NODE_ENV=test`,
  `BASE_URL`, `DEV`, `SSR`, `MODE`, `TEST` and `VITEST*` for the code it tests. The generated
  projects inherited them, and Vite then built React's development bundle.
- **The generated `playwright.config.ts` runs one worker in CI**, as Playwright's own starter does
  ([parallelism](https://playwright.dev/docs/test-parallel#limit-workers)). On this laptop, with
  1.4 GB of memory free, four browsers beside a production server left pages waiting on static
  files until the 30 s timeout. The suite runs `pnpm e2e` with `CI=1`.
- **The Docker test runs on Linux only.** GitHub's Windows runners run Windows containers, and the
  image is a Linux one. The container shares the host network, so the stub on `127.0.0.1` is
  reachable.
- **pnpm 11 reads `pnpm_config_*` variables, not `npm_config_*`.** The AC11 test sets
  `pnpm_config_registry` to a closed port, with no retries.
- **The forwarder never cancels the browser's upload; it reads the rest and drops it, and answers a
  refusal only once the upload has ended** (bounded by `API_TIMEOUT_MS`). The scaffold suite found
  that a chunked 11 MB upload crashed medium's production server: cancelling the request body,
  which `pipeThrough` does when the limit errors it, made Node's request-to-web-stream adapter
  throw `ERR_INVALID_STATE: Controller is already closed`, uncaught, from the next `data` event.
  Not cancelling kept the server alive, but answering first and closing with data unread reset the
  connection, so the client never read the 413 (6 of 6 resets on Windows). The same applies to a
  502 on an upload the API never took. `forward-to-api.test.ts` now checks that a refused upload is
  read to its end, never cancelled, before the answer (streamed, declared and unreachable cases).
- **Each probe in the suite opens its own connection** (`agent: false`): a server may close a
  connection after refusing a large body, and Node's keep-alive agent would hand it to the next
  probe.
- **The upstream watch compares only the files the templates follow**, and reduces
  `package.json` to its scripts and dependency majors (minors below 1.0). Otherwise every patch
  release would open an issue.

- **Fix round 2 (Vision), 2026-12-02:**
  - **Light's nginx retries a request on the API's next address only when the connection failed**
    (`proxy_next_upstream error`), not `off` as V17 suggested: a timed-out request is still answered 504
    at once (V17's point), but a host whose first address refuses connections still fails over. nginx
    never resends a POST on its own
    ([proxy_next_upstream](https://nginx.org/en/docs/http/ngx_http_proxy_module.html#proxy_next_upstream)).
  - **An https `API_URL` is verified against the image's CA bundle with SNI**, depth 3 (a leaf, two
    intermediates, a root); nginx's default depth of 1 rejects ordinary public chains
    ([proxy_ssl_verify](https://nginx.org/en/docs/http/ngx_http_proxy_module.html#proxy_ssl_verify)).
  - **The bad-path check runs twice in light's nginx**: before routing, for a raw path starting
    `/api` or `/health/ready` (so `/api/../x` is 400, not the app); and inside the two forwarding
    locations, on the raw path of anything nginx resolved into them, because `proxy_pass` with no URI
    sends the API the path as the browser wrote it.
  - **The browser client's timeout still covers the body**, so a stalled answer cannot hang a call; the
    body now fails with `ApiError` `timeout` (`withBodyTimeout` in `transport.ts`), which `readJson` and
    the generated client both see. The forwarder's timeout, by contrast, stops once the headers arrive,
    as the spec's 504 is "no answer within `API_TIMEOUT_MS`".
  - **The stalled-body client test stubs `fetch`, not MSW**: MSW's socket interceptor trips an
    internal assertion in Node's fetch (`assert(!this.aborted)`) when a mocked body is aborted. The
    stand-in errors the body with the signal's reason, as the real fetch does.
  - **`init` in a fresh GitHub repository records moarch-web's own rendering hash for the kept README
    and the merged `.gitignore`**, so `update` reads them as files the owner edited: left alone, and
    listed for review only once their template changes (V9).
  - **A folder where moarch-web expects a file is refused with a message** (`NotAFileError` in
    `src/disk.ts`, reported by `runProgram`), not listed as a conflict: every command reads before it
    writes, so one check covers `init`, `create feature`, `update` and `doctor` (V10).
  - **Medium's pages are `Cache-Control: private, no-store`** (U8) through `keepPagesOutOfSharedCaches`,
    which only touches `text/html` answers, so a forwarded API answer keeps its own caching. Heavy's
    pages already get Next's `private, no-cache, no-store` for a dynamic render; the scaffold test checks
    both.

## Noticed, not touched

- One real `init` on Windows failed in `pnpm install` with `EPERM` (a file lock while pnpm linked
  `node_modules`); the retry in a fresh folder passed. `init` reported it as specified (step, output,
  `doctor --fix`). The scaffold suite's Windows run may meet the same flake.
- On this machine, AVG Antivirus's HTTPS scanning re-signs traffic with its own root, which containers
  do not trust, so `docker build` cannot download pnpm until the scanning is paused. Not a product bug;
  the Docker Desktop suite ran with it paused (18/18 on 2026-12-02). One earlier run, while the scaffold
  suite was running alongside it, hung for 20 minutes on the chunked 11 MB upload (AC18); the next run
  of the same templates passed. Worth watching on CI.
- Ultron's lows that Vision said can be accepted, left open: U7 (headers missing on redirects, 405/204
  and error JSON), U10 (writes follow a planted symlink), U12 (light's dev/preview proxy forwards a
  chunked body over 10 MB), U15 (heavy answers an absolute-form request line with a 308), U16 (`toUrl`
  resolves `//evil.example/x`; CSP blocks it).
- Vision's nits: N1 (the spec's Shape names `src/frameworks.ts`, which does not exist) and N3 (the agent
  hook treats a path on another Windows drive as inside the project, `templates/ai/format-edited-file.mjs.eta`).
  N2 was fixed in passing by V14's `describeFile`.
- `callSdk` in `templates/common/src/lib/api/client.ts.eta`: when the generated client itself rejects
  (rather than resolving with `error`), the rejection passes through unchanged. Since `withBodyTimeout`
  it is an `ApiError` for a timeout; other rejections are not mapped.

## How to see it

```bash
pnpm install && pnpm build
node dist/cli.mjs init shop --framework start --all   # or vite / next
cd shop && pnpm check && pnpm build && pnpm e2e
API_URL=http://localhost:8000 APP_ORIGIN=http://localhost:3000 pnpm start
node <repo>/dist/cli.mjs create feature orders        # after putting an API description in openapi.json
node <repo>/dist/cli.mjs update --list
node <repo>/dist/cli.mjs doctor
```

In the repo:

- `pnpm check` runs the fast suite.
- `MOARCH_WEB_SCAFFOLD_FRAMEWORK=vite|start|next pnpm test:scaffold` runs the scaffold suite.
- `pnpm upstream:watch` runs the upstream watch.

## Fix rounds

- 2026-12-01, from Ultron (round 1): U1–U6 fixed. U7–U17 and S1–S3 left open at the user's
  word ("fix none now"); they are under "Noticed, not touched".
  - **U1** (planted `git.cmd` / `pnpm.cmd` ran on Windows): `spawnRunner` no longer lets
    cross-spawn search the project folder. `findOnPath` in `src/processes.ts` looks the command
    up in the absolute PATH folders only (an empty or relative entry is skipped, and `.\git` is
    never looked up), then starts it by absolute path. Proof: `tests/planted-commands.test.ts`
    (both of Ultron's tests, now green) and three `findOnPath` tests in `tests/processes.test.ts`.
  - **U2** (`create feature index` overwrote the handler index): `index` is now a reserved
    feature name, with its reason (`src/naming.ts`). `FilePlan.edit` also refuses a path already
    planned as a new file, so no other collision can silently replace one
    (`tests/file-plan.test.ts`). Proof: `tests/feature-name-collisions.test.ts` (vite, start, next)
    and `tests/naming.test.ts`.
  - **U3** (self-referencing schema made the example answer grow exponentially): `exampleValue`
    in `src/openapi.ts` ends a `$ref` that it is already inside with `null`, and one answer holds
    at most 500 values. The cap is what stops a chain of distinct schemas that each need four of
    the next, which no cycle check sees. Proof: two tests in `tests/openapi.test.ts`; before the
    fix the first ran the worker out of memory.
  - **U4** (colliding function names gave duplicate imports): `withoutNameClashes` in
    `src/feature.ts` skips, with the usual warning, an operation whose function, hook or answer
    type name another operation or the hooks file already uses (`list_orders` + `listOrders`,
    `use_query`, `call_sdk`). Proof: `tests/create-feature.test.ts` (U4 block).
  - **U6** (raw stack trace when an anchor file is gone or a write fails): new
    `AnchorFileMissingError` names the file, the anchor and the line to restore;
    `runCreateFeature` also reports `WriteFailedError` and exits 1. Proof: `tests/create-feature.test.ts`
    (U6 block).
  - **U5** (heavy always sent `X-Forwarded-Host: localhost:3000`): the forwarder sends the `Host`
    header the request carried, falling back to the URL's host (`forward-to-api.ts.eta`). Next
    builds `request.url` from its own configured host and port, which is why only heavy was wrong.
    Proof: scaffold test "tells the API the host the app was reached at" (red on heavy before:
    `localhost:3000`, green after; medium green) and a unit test in the generated project's
    `forward-to-api.test.ts`.
- 2026-12-02, from Vision (round 1): V1–V17, and Vision's "fix now" Ultron items U8, U9, U11, U13, U14,
  U17 and S3, at the user's word ("must + should + Ultron recs"). Nits N1 and N3 and the lows Vision
  said can be accepted are under "Noticed, not touched".
  - **V1** (spec changed without approval): the user approved all five as built; the spec's text and
    Decisions now say so, with a Stark row in `status.md`.
  - **V2** (`update` crashed on a missing folder, with no rollback): `update` writes through
    `FilePlan` / `writePlan` (`writeRefreshed` in `src/commands/update.ts`). Proof: `tests/update.test.ts`
    "restores a deleted file whose folder is gone too" (red: raw `ENOENT`) and "undoes every write and
    leaves the manifest when a write fails partway" (red: exit 0, files kept).
  - **V3** (S1, a missing asset's 404 cached for a year): `add_header Cache-Control … immutable` without
    `always`. Proof: `docker-desktop.test.ts` "does not let a cache keep a missing asset's 404 for a
    year" (red on the old templates, green now).
  - **V4** (S2, no SNI, no certificate check): `proxy_ssl_server_name`, `proxy_ssl_verify`, the image's
    CA bundle, depth 3. Proof: `docker-desktop.test.ts` "with an https API_URL" (a self-signed https stub
    for `api.test`): "names the API's host in the TLS handshake" and "refuses an API whose certificate
    no trusted authority signed, with 502" (both red before).
  - **V5** (timeouts outliving the headers): the forwarder's clock stops when the headers arrive; the
    browser client's body read fails as `ApiError` `timeout`. Proof, in the generated projects:
    `forward-to-api.test.ts` "streams a whole answer that started in time" and `client.test.ts` "reports
    an answer whose body stalls past the timeout as a timeout" (both red before). The client fix first
    lost the answer's headers in jsdom (the scaffold suite's `create feature` tests caught it); the
    regression test "keeps every header the API sent" proves the entry-by-entry copy.
  - **V6**: ESLint's return-type override narrowed to the hook's path; approval recorded. Proof:
    `project.test.ts` "pnpm lint fails on a function with no return type in a plain JavaScript module"
    (lint passed it before).
  - **V7**: `spawnRunner` never reports a command it found and ran as missing. Proof:
    `tests/processes.test.ts` "never reports an installed command as missing…".
  - **V8**: light's bad-path check applies to `/api…` and `/health/ready` only. Proof:
    `docker-desktop.test.ts` "serves an app path with an encoded slash as the app" (400 before).
  - **V9**: see Decisions (kept files' hashes). Proof: `tests/update.test.ts` "finds a project
    initialised in a fresh GitHub repository up to date" (red: "Conflict").
  - **V10**: `NotAFileError` from `src/disk.ts`. Proof: `tests/cli.test.ts` "a folder where moarch-web
    expects a file" (init, update, doctor; red: raw `EISDIR`).
  - **V11**: the 413 tests assert that the stub received nothing.
  - **V12**: `api-status-panel.test.tsx` "checking again": every 30 seconds; when the tab is shown again;
    when the connection comes back. Each one was seen failing with its own flag turned off.
  - **V13 / U11**: Semantic Versioning precedence for prereleases. Proof: `tests/version-floors.test.ts`
    (prerelease ordering; `16.0.10-canary.3` flagged).
  - **V14 / N2**: `runUpdate` split into `printDiffs`, `printReport` (with `describeFile`),
    `writeRefreshed` and `updatedHashes`.
  - **V15**: one `readIfExists` (`src/disk.ts`), one `isRecord` (`src/json-values.ts`), one
    `recordedOptions` (`src/manifest.ts`), and `SHADCN_COMPONENTS` exported from `catalog.ts` for the
    upstream watch.
  - **V16**: ADR 0007 says the watch compares upstream with its stored snapshot.
  - **V17**: `proxy_next_upstream error` (see Decisions for why not `off`). Checked by rendering only:
    the Docker Desktop setup has no host with several addresses to prove the retry on.
  - **U8**: `keepPagesOutOfSharedCaches`. Proof: the generated `request-guards.test.ts` ("caching") and
    `project.test.ts` "keeps every page that carries a nonce out of shared caches" (medium had no
    `Cache-Control` before, checked by hand against its production server).
  - **U9**: `ManifestError` makes every line printable (`printable` now in `src/output.ts`). Proof:
    `tests/manifest.test.ts` "never echoes terminal control codes…" (red: ESC and BEL in the message).
  - **U13**: `Bash(pnpm test *)` removed. Proof: `tests/agent-guide.test.ts` "allows no command whose
    arguments an agent chooses".
  - **U14**: the generated `docs/SECURITY.md` says a GET passes the Origin check, so a state change uses
    another method; on medium, `createServerFn({ method: "POST" })`.
  - **U17**: the entrypoint accepts only host, address and port characters in `API_URL`, and
    `API_TIMEOUT_MS` above 0. Proof: `docker-desktop.test.ts` "refuses to start with an API_URL that
    carries nginx directives" and "…with an API_TIMEOUT_MS of 0" (both started before); the check was
    also run under busybox `sh` with good and hostile values.
  - **S3**: `persist-credentials: false` on the upstream watch's checkout.
- 2026-12-02, from Ultron (round 2): U18–U27, at the user's word ("highs + mediums + lows"). S4–S8
  stay with Vision.
  - **Two findings came back, so two premises failed.**
    - U18 brings back U17. The premise was: "the Docker Desktop run on Windows shows how the image
      behaves everywhere." It does not hold, because a Windows build context marks every file
      executable, while a Linux or macOS checkout gives `10-check-api-url.envsh` mode 0644. nginx's
      entrypoint skips a `.envsh` file that is not executable. Ultron's image, built with the file at
      0644, logged "Ignoring …, not executable".
    - U20 brings back U1. The premise was: "starting the command by its absolute path keeps the
      project folder out of every process moarch-web starts." It does not hold, because that command
      can be a batch shim: npm's `pnpm.cmd` starts `node` by its bare name, and cmd.exe looks in the
      current folder first. Ultron's `node.cmd`, planted in the project, ran.
  - **U18**: `COPY --chmod=0755` for the check file in the light Dockerfile. Proof:
    `tests/light-image-api-url-check.test.ts` (Ultron's; red before). On Linux CI, `docker.test.ts`
    "refuses to start without API_URL, naming it" also depends on it.
  - **U19**: `heyApiFunctionName` adds hey-api 0.99's trailing underscore to the names it reserves.
    The list was copied from hey-api's `keywords`, and checked by running hey-api 0.99 on a scratch
    description: `delete_`, `class_`, `history_`, `setTimeout_`, `type_`, `async_`, `window_`, and
    `Map` → `map`. Hook and type names drop the underscore (`useHistory`, `HistoryAnswer`). This is a
    user decision (spec, Decisions). The `delete` and `class` cases of the openapi test "skips an
    operation whose derived name … is not a valid identifier" became naming cases instead. Proof:
    `tests/hey-api-renamed-functions.test.ts` (Ultron's; red before), the naming cases in
    `tests/openapi.test.ts`, and `tests/create-feature.test.ts` "imports a name hey-api reserves with
    its underscore, and names the hook without it (U19)" (red: the hook was `useHistory_`).
  - **U20**: `childEnvironment` in `src/processes.ts` sets `NoDefaultCurrentDirectoryInExePath=1` on
    Windows, replacing any other spelling of the name. Proof: Ultron's
    `tests/planted-commands-through-shims.test.ts` (red before), and `tests/processes.test.ts` "the
    environment a child process gets (U20)". The spelling case was seen failing by mutation.
  - **U21**: `create feature` refuses a name whose camelCase form is an existing feature's, naming that
    feature. Proof: `tests/create-feature.test.ts` "refuses orders2's twin orders-2…" and "…a-1b's twin
    a1b…" (red: both written).
  - **U22**: `options` and `queryClient` were added to `NAMES_IN_THE_HOOKS_FILE`. Proof:
    `tests/create-feature.test.ts` "skips an operation named options…" (red: written). `query_client`
    was already caught through its hook name.
  - **U23**: the manifest is the last file of the same `FilePlan`, in `create feature` and in
    `update`, so a manifest that cannot be written undoes the run. Proof: `tests/create-feature.test.ts`
    "leaves nothing half written when the manifest cannot be written (U23)" (a read-only manifest) and
    `tests/update.test.ts` "undoes every write, without a stack trace, when the manifest cannot be
    written (U23)". Both were red with a raw `EPERM` or `Error`, and files were left behind.
  - **U24**: `create feature` reads anchor files through `readIfExists` and reports `NotAFileError`.
    Proof: `tests/create-feature.test.ts` "names a folder that sits where an anchor file should be…"
    (red: raw `EISDIR`).
  - **U25**: heavy's `server.ts` sets `X-Forwarded-Proto: http` (how it was reached) before Next builds
    `request.url`. Under `next dev` there is no `server.ts`, so the generated `docs/SECURITY.md` (heavy)
    says that both forwarded headers pass as sent there. Proof: `tests/scaffold/project.test.ts` "tells
    the API the protocol the app was reached by, not one the client claims (U25)" (red on next:
    received `https`).
  - **U26**: `doctor`'s report passes every message through `printable`. Proof:
    `tests/doctor-command.test.ts` "never sends terminal escape codes from a cloned project's files to
    the terminal (U26)" (red: ESC, BEL, ESC).
  - **U27**: light's climbing-path pattern now matches the rule in `forwardTarget`: a `.` or `..`
    segment, with its dots and slashes in any spelling, or a backslash or NUL, raw or encoded. An
    encoded slash or dot inside a segment is forwarded. Proof: `tests/nginx-paths.test.ts` (new, fast
    suite, so CI runs it too). It reads the three `$request_uri` checks out of the rendered config and
    tests 13 refused and 7 forwarded paths; it was red on `a%2Fb`, `50%2E5`, `/files/a%2Fb` and `%00`.
    `docker-desktop.test.ts` also has "forwards %s as it was sent, as medium and heavy do (U27)".
  - Ultron also declared a `security` tag in `vitest.config.ts`, for his proof tests.
