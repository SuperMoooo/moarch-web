# moarch-web 0.1.0: the scaffold foundation

## Problem

The maintainer starts Flutter apps with `moarch` and FastAPI backends with
`moarch-py`. Both write a project in the maintainer's conventions and keep it
current afterwards (`update`, `doctor`). For the web there is nothing. Each
React app starts from create-vite or create-next-app and gets its lint rules,
folder layout, API client, security headers and agent guide wired by hand,
differently every time, with nothing to bring it up to date later. The goal is
a planned stack across mobile, API and web; this feature is the web third.

moarch-web 0.1.0 is the first trip: the CLI itself, `init` for the three
frameworks, `create feature`, `update` and `doctor`. Sign-in, presets and
product options are later trips (see Out of scope).

## Behaviour

Words in **bold** are defined in `GLOSSARY.md`. "Medium and heavy" means the
frameworks with a **web server** (TanStack Start, Next.js). "Light" is the Vite
single-page app.

### `moarch-web init [name]`

1. **Name.** With a name, `init` creates `./<name>`. Without one, it uses the
   current folder and takes the folder's name as the project name. Either way
   the name must:
   - use only lowercase letters, digits and single hyphens between them (no
     `--`, no hyphen at the end);
   - start with a letter;
   - be at most 50 characters;
   - not be a Windows device name (`con`, `prn`, `aux`, `nul`, `com1`–`com9`,
     `lpt1`–`lpt9`);
   - not be a package the project depends on (`react`, `next`, `vite`, …).

   Anything else stops `init` with a message stating the rule; nothing is
   written.
2. **Framework.** The wizard asks "How big is the app?":
   - *Light: Vite + TanStack Router.* A single-page app, for apps behind a login.
   - *Medium: TanStack Start.* Server-rendered, for public pages that need SEO.
   - *Heavy: Next.js.* For large public products.

   `--framework vite|start|next` skips the question. The framework is never
   assumed: without a terminal, or with `--all`, a missing `--framework`
   stops `init` with a message naming the flag; nothing is written.
3. **What to generate.** One checklist, every **checklist option** ticked to
   begin with:
   - GitHub Actions CI
   - Dockerfile
   - Git hooks (lefthook)
   - AI agent guide
   - End-to-end tests (Playwright)
   - shadcn/ui

   `--all`, or no terminal, takes the defaults without asking. Choosing some
   options but not others needs a terminal, as in the siblings.
4. **Plan.** Every file is rendered in memory first, then checked against
   what is on disk:
   - a file that exists with identical content is not a conflict;
   - an existing `.gitignore` is kept, with the lines it lacks appended;
   - an existing `README.md` is kept, and moarch-web's is skipped and listed.

   That lets `init` run in a freshly created GitHub repository. Any other
   existing file is a conflict: `init` lists every conflicting file and writes
   nothing (exit 1).
5. **`--dry-run`** prints every file it would write and every package it
   would install, then stops. It writes nothing and makes no network request.
6. **Write.** The files are written. If a write fails partway (disk full, a
   Windows file lock), every file written in this run is removed again and
   `init` exits 1, so nothing is left half-written. Then, in this order:
   1. `.env`, copied from `.env.example` with local values (gitignored, not in
      the manifest);
   2. `.moarch-web.yaml`, which records the project name, the framework, the
      ticked options, the features (none yet), the moarch-web version that
      generated it, and a hash of each generated file;
   3. `git init`, unless the folder is already inside a repository. If git is
      missing, `init` warns and carries on.

   Then, unless `--no-install`:
   1. `pnpm install`;
   2. `pnpm api:generate`, which writes the API client;
   3. `pnpm routes` on light and medium, which writes TanStack's route tree;
   4. `lefthook install`, only when the project is the root of its git
      repository;
   5. Prettier over the project;
   6. the hashes recorded again, so formatting never makes a file look edited.
7. **Inside an existing repository** (the project is not the git root),
   `init` skips `git init` and `lefthook install`, because the latter would
   replace the outer repository's hooks. The next steps say that GitHub only
   runs workflows from the repository's root `.github/`.
8. **When a step after the manifest fails** (pnpm missing, the install
   failing, `api:generate`, `routes` or Prettier failing), the files and
   `.moarch-web.yaml` stay on disk. The message names the step, its error,
   how to install pnpm if it was missing, and `moarch-web doctor --fix` to
   finish (exit 1).
9. **Next steps** are printed:
   - `cd`, then `pnpm dev`;
   - `pnpm exec playwright install chromium` before the first `pnpm e2e` (init
     never downloads browsers);
   - `pnpm api:pull` once the API runs;
   - `moarch-web create feature <name>`.

### What a fresh project does

- **`pnpm dev`** serves the app on every framework.
- **The home page shows the API's status.** The panel fetches `/health/ready`
  in the browser on every framework, never during server rendering. It
  refetches every 30 seconds, when the window regains focus, and when the
  connection comes back. It shows:
  - **Loading:** a skeleton.
  - **Ready:** 200 with `status: "ok"`.
  - **Not ready:** 503 with `status: "unavailable"`, listing each dependency
    that is not `"ok"`. moarch-py answers this 503 with its normal body, not
    the error shape, so the panel reads it as data, with its own Zod schema,
    and never retries it.
  - **Not available:** 404, meaning the API has no readiness endpoint.
  - **Unreachable:** any other outcome: a network error, a timeout, another
    5xx, a body that is not JSON (an HTML 502), or a 200 whose body does not
    match the schema. Shows the request ID.
  - **Offline:** the browser is offline. Shows "You're offline".

  The panel calls the client by path, not through a generated function name.
  An API that renames its operations, or has no readiness endpoint, therefore
  never breaks the project's typecheck.
- **Not-found page** for unknown routes. Medium and heavy answer it with a
  404. Light's static host serves the app for every path, so it answers 200;
  the docs say so.
- **Error page** for any thrown error. It shows a message and a reference:
  - the request ID, when the error came from an API call;
  - Next's error digest, for a server error on heavy;
  - otherwise no reference.

  In a production build it never shows a stack trace or the server's error
  message.
- **After a deploy**, a failed load of a route's code means a new version
  replaced it. The trigger is Vite's `vite:preloadError`, a failed TanStack
  lazy route import, or Next's `ChunkLoadError`.
  - The app reloads once. A timestamp in `sessionStorage` (one per tab)
    guards it: a second failure within 10 seconds shows the error page
    instead.
  - While offline it does not reload. It shows "You're offline" and reloads
    when the connection returns.
  - On light, nginx serves `index.html` with `Cache-Control: no-cache` and
    `/assets/*` with `public, max-age=31536000, immutable`. A missing
    `/assets/*` file is a 404, never the app shell.
  - On heavy, `deploymentId` comes from `DEPLOYMENT_ID` at build time, falling
    back to the git commit, then to the build time.
- **Navigation.** The navigation lists Home. `create feature` adds a link per
  feature.
- **Every call through the API client:**
  - **IDs.** It gets a new `X-Request-ID`. Every write (POST, PUT, PATCH,
    DELETE) also gets a new `Idempotency-Key`. Both stay the same on every
    retry of that call.
  - **Retries.** The client has the one retry policy. It retries network
    errors and 502, 503 and 504: a GET up to 2 times, and a write up to 2
    times only because it carries an idempotency key. The waits are 300 ms
    and then 1 s. TanStack Query's own retry is off.
  - **Responses** are checked against the Zod schemas generated from the
    **API description**.
  - **Errors** become a typed `ApiError` with `status`, `code`, `message`,
    `requestId` and, for validation errors, `fieldErrors`. The request ID is
    the response's `X-Request-ID` when present, otherwise the one sent.

    | The API answered | `code` | `message` |
    | --- | --- | --- |
    | moarch-py's `{"error":{"code","message"}}` | its code | its message |
    | FastAPI's `{"detail":"…"}` | `http_<status>` | the detail |
    | FastAPI's 422 `{"detail":[{loc,msg,…}]}` | `validation_error` | the first `msg`; `fieldErrors` maps each `loc` to its `msg` |
    | a body that is not JSON, or fails the schema | `unexpected_response` | |
    | no answer | `network_error` | |
    | too slow | `timeout` | |
- **Forwarding.** Browser code only calls its own origin. Calls to `/api/…`
  and to exactly `/health/ready` are forwarded to `API_URL`:
  - in development, by the dev server;
  - in production on light, by the nginx in its Docker image;
  - in production on medium and heavy, by the web server.

  `/health` itself is not forwarded: the web app's own container health check
  requests `/`, so the web app never shows as down just because the API is.
  `API_URL` is read when the server or container starts, so one build runs
  against any API. Server-side code on medium and heavy calls `API_URL`
  directly. How forwarding behaves (all frameworks, dev and production):
  - **Path.** The path is normalised, with encoded dot segments resolved, and
    must still start with `/api/` or equal `/health/ready`. Otherwise the
    answer is 400. The target is always `API_URL` plus that path and the
    query string; the browser can never choose the host. One exception, in
    `next dev` only: a path such as `/api/../x` gets Next's not-found page
    (404), since Next resolves it before any app code runs. Nothing reaches
    the API (see Decisions).
  - **Request headers.** Only these are passed on: `Content-Type`,
    `Content-Length`, `Accept`, `Accept-Language`, `If-None-Match`,
    `If-Modified-Since`, `X-Request-ID`, `Idempotency-Key`. Everything else is
    dropped, including `Cookie` and `Authorization` (sign-in decides those).
  - **Request ID.** An incoming `X-Request-ID` that matches moarch-py's rule
    `[A-Za-z0-9._-]{1,128}` is kept; any other is replaced with a new one.
  - **The user's address.** `X-Forwarded-For` gets the address the request
    came from appended, nginx's `$proxy_add_x_forwarded_for` behaviour.
    `X-Forwarded-Proto` and `X-Forwarded-Host` are set. The API decides which
    entries to trust (see Out of scope: moarch-py's trusted proxies).
  - **Response.** The status and body are streamed back. All headers are
    passed except hop-by-hop headers and `Set-Cookie`.
  - **Failures** answer in moarch-py's error shape, with an `X-Request-ID`:

    | When | Status | `code` |
    | --- | --- | --- |
    | the request body is over 10 MB | 413 | `payload_too_large` |
    | no answer within `API_TIMEOUT_MS` (default 30000) | 504 | `api_timeout` |
    | the API cannot be reached | 502 | `api_unreachable` |
- **Headers on every response**, including 404s, error pages, static files
  and forwarded responses. nginx uses `add_header … always` in every
  `location`; medium and heavy set them in middleware.
  - **Content-Security-Policy in production:**
    - `default-src 'self'`
    - `script-src`: `'self' 'nonce-<new per response>' 'strict-dynamic'` on
      medium and heavy, `'self'` on light. Never `'unsafe-inline'` or
      `'unsafe-eval'`. The nonce makes every page on medium and heavy render
      per request (see Decisions).
    - `style-src 'self' 'unsafe-inline'`. React's `style` attributes and Radix
      need it, and no script can run from a style.
    - `img-src 'self' data: blob:`, `font-src 'self'`, `connect-src 'self'`
    - `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`,
      `frame-ancestors 'none'`, `upgrade-insecure-requests`

    In development only, the dev server's own needs are added: `'unsafe-eval'`
    on Next, and `ws:` for hot reload.
  - **The other headers:**
    - `Strict-Transport-Security: max-age=63072000; includeSubDomains`
    - `X-Content-Type-Options: nosniff`
    - `Referrer-Policy: strict-origin-when-cross-origin`
    - `Permissions-Policy: camera=(), microphone=(), geolocation=()`
    - `X-Frame-Options: DENY`
- **Origin check (medium and heavy).** The app's own origin is `APP_ORIGIN`,
  a server-only config value: required in production, and the dev server's
  URL in development.
  - A request other than GET, HEAD or OPTIONS is refused when its `Origin` is
    missing, is `null`, or is not exactly `APP_ORIGIN` (scheme, host and
    port).
  - The refusal is a 403 with code `forbidden_origin`, and the request is not
    forwarded.
  - `X-Forwarded-Host` and `X-Forwarded-Proto` never decide it.
- **Middleware order (medium and heavy):**
  1. request ID;
  2. security headers;
  3. the Origin check;
  4. an empty session slot marked by an **anchor**, which the sign-in trip
     fills.
- **Config** is typed and validated, and split into two parts:
  - **Server-only** (`API_URL`, `APP_ORIGIN`, `API_TIMEOUT_MS`). Checked when
    the server starts, not at build, so `pnpm build` needs none of it. A
    missing or invalid value stops the server with a message naming the
    variable.
  - **Public.** Checked at build.

  On medium and heavy, importing the server-only part into browser code fails
  `pnpm build`. Light has no server-only config: its nginx container refuses
  to start, naming the variable, when `API_URL` is unset or is not an
  http(s) URL.
- **`pnpm api:pull`** fetches `${API_URL}/openapi.json`, with `API_URL` taken
  from `.env`, into `openapi.json`.
- **`pnpm check`** runs `routes` (light and medium), the typecheck, lint,
  format check and unit tests. It is what "done" means for people, agents and
  CI.
- **Formatting stays stable.** Prettier and its Tailwind plugin are pinned to
  exact versions, so formatting never drifts under the manifest's hashes.
- **Line endings.** `.gitattributes` sets `* text=auto eol=lf`, so a Windows
  clone passes the format check.

### `moarch-web create feature <name> [-p <project>] [--dry-run]`

1. **Refusals.** It stops, writes nothing and exits 1 when:
   - the folder has no `.moarch-web.yaml`, or it cannot be read;
   - the name breaks the project-name rule;
   - the name is `api`, `health` or `assets`;
   - `src/features/<name>/` already exists;
   - `openapi.json` is missing or is not a valid OpenAPI document. The message
     says to run `pnpm api:pull`;
   - an anchor it needs is missing. The message names the file, the anchor
     and the line to restore.

   Forwarding matches `/api/` and `/health/ready` exactly, so names such as
   `api-keys` and `healthy` are fine.
2. **Matching the API description.** It takes the operations whose tag
   matches the name, with case ignored and spaces counted as hyphens
   (`order-items` matches moarch-py's `"Order Items"`). Function names are
   derived from operation IDs the way hey-api derives them. An operation whose
   derived name is not a valid identifier is skipped, with a warning. So is
   an operation whose path is outside `/api/`: the browser reaches the API
   only through the app's `/api/…`, so its hook could never answer.
3. **The API description is not trusted.** It can come from any third-party
   API. Text taken from it (tags, operation IDs, summaries, descriptions) only
   ever enters generated code as an escaped string literal, through one
   escaping helper; Eta's HTML auto-escaping is off.
4. **What it writes**, in the project's framework:
   - a thin route file;
   - `src/features/<name>/` with a page component and its test;
   - an MSW mock handler, at the `// moarch:handler-imports` and
     `// moarch:handlers` anchors;
   - a navigation link, at `// moarch:nav` in the nav-links array.
5. **When operations matched**, `api/` gets a query hook per GET and a
   mutation per write, wrapping the generated client. The page lists the
   first GET that has no path parameters and no required query parameters,
   and whose 200 response is an array or an object with an `items` array
   (moarch-py's page shape). It shows a table of each item's top-level scalar
   fields. The MSW handler answers with one example item built from the
   schema's required fields (`"example"`, `1`, `true`, an enum's first value;
   a string with a `format` gets a value of that format, such as
   `2026-01-01T00:00:00Z` for `date-time`), plus `total: 1` for a page.
6. **When none matched**, or none is listable, the page has no data, and the
   command says so.
7. **Afterwards**, when `node_modules` exists, it runs `pnpm api:generate`,
   `pnpm routes` (light and medium) and Prettier on what it wrote. It records
   the feature's name in the manifest, not its files' hashes. `update` never
   refreshes a feature's files.

### `moarch-web update [name|group] [--list] [--diff] [--dry-run] [--force]`

Renders every catalog file for the project's recorded name, framework and
options, formats the result with the project's own Prettier, and compares it
with `.moarch-web.yaml` and the disk:

| The file is | What `update` does |
| --- | --- |
| untouched, and its template changed | refreshes it (**refresh**) |
| an **edited file** whose template also changed (**needs review**) | lists it, never writes it unless `--force`, exit 1 |
| an edited file whose template is unchanged | leaves it alone |
| new in this moarch-web version | lists it; `update <name>` adds it, unless the path is taken, in which case it is listed as a conflict and not written |
| no longer generated | lists it, for the owner to delete |
| deleted by the owner | lists it; restored only by `update <name>` |

- It writes the refreshable files even when others need review, and still
  exits 1 while any needs review.
- `--force` covers only the names or groups given, or everything when none
  are.
- `--list` prints every name and group.
- `--diff <name>` prints what a refresh would change.
- `--dry-run` writes nothing.
- When a refreshed or added file needs a package that `package.json` lacks,
  it says so and points at `doctor --fix`.
- It never touches `package.json`, `pnpm-lock.yaml`, `openapi.json`, the
  generated client, `routeTree.gen.ts`, `.env`, any feature's files, or the
  nav-links and handler index files that `create feature` adds lines to.
- It refuses, saying what to run, when `.moarch-web.yaml` is missing or
  unreadable, when a newer moarch-web wrote it, or when `node_modules` is
  missing (it needs the project's Prettier).

### `moarch-web doctor [--fix]`

It reports one finding per problem. `--fix` repairs what needs no decision,
then checks again. Exit 1 while any failure remains; notes never fail.

| Finding | Kind | `--fix` |
| --- | --- | --- |
| `.moarch-web.yaml` missing or unreadable | failure | none: not a moarch-web project |
| a newer moarch-web wrote `.moarch-web.yaml` | note | none |
| the recorded framework disagrees with `package.json` (light: `vite` and `@tanstack/react-router` without `@tanstack/react-start`; medium: `@tanstack/react-start`; heavy: `next`) | failure | none: listed |
| `node_modules` missing, or `package.json` and the lockfile disagree (compared offline) | failure | `pnpm install`, `api:generate`, `routes`, Prettier, re-record untouched files |
| the generated client missing, or not what `openapi.json` generates | failure | `pnpm api:generate` |
| a package the templates need is missing from `package.json` | failure | `pnpm add` at the range in moarch-web's table |
| pnpm missing, or a different major from `packageManager` | failure | none: says how to install it |
| Node's major differs from `.nvmrc` | failure | none: listed |
| an anchor that `create feature` needs is missing | failure | none: prints the line to restore |
| a resolved package version (from the lockfile) is below a known-vulnerability floor, e.g. `next` below 16.0.10 on the 16.0 line | failure | none: names the safe version, and pnpm's `minimumReleaseAgeExclude` for a patch younger than a day |
| the installed Prettier or Tailwind plugin differs from the pinned version | note | none |
| a generated file is missing from disk | note: the owner may have deleted it on purpose | none: `update <name>` restores it |

### Two branches at once

`.moarch-web.yaml` keeps its features and hashes sorted, one per line, so two
branches that each add a feature usually merge without a conflict. The docs
say to resolve a `routeTree.gen.ts` conflict by taking either side and
running `pnpm routes`.

## Acceptance criteria

The suites, and where each criterion is checked:
- **Fast suite:** moarch-web's own tests. No network; runs on Ubuntu and
  Windows.
- **Scaffold suite:** generates real projects, installs them, and runs their
  commands, Docker images and Playwright. Needs a network; runs in CI on
  Ubuntu for every framework, and on Windows for light.
- **Project tests:** the tests inside a generated project, run by
  `pnpm check` in the scaffold suite.

- **AC1** (fast): `moarch-web init shop --framework vite --dry-run` prints
  every file and package, leaves the folder unchanged, and makes no network
  request, with network access stubbed to fail.
- **AC2** (scaffold): for each framework, `init <name> --framework <f> --all`,
  then in the project `pnpm check`, `pnpm build` and `pnpm e2e`, all exit 0.
- **AC3** (scaffold): for each framework, the combination with every option
  unticked (the plain UI kit) passes `pnpm check` and `pnpm build`.
- **AC4** (fast): for each framework and every combination of the six
  options, every file renders, and `prettier --check --ignore-unknown` passes
  on the rendered files.
- **AC5** (fast): running `init --no-install` twice with the same answers and
  version writes byte-identical files.
- **AC6** (fast): each of these exits 1, prints the name rule and writes
  nothing:
  - `init Shop`, `init "my app"`, `init ../x`, `init a--b`, `init con`,
    `init react`;
  - a 51-character name;
  - `init` with no name inside a folder named `My App`.
- **AC7** (fast): in a folder holding a different `src/main.tsx`, `init`
  lists it, writes nothing and exits 1. In a folder holding only `.git`, a
  `LICENSE`, a `README.md` and a `.gitignore`:
  - `init` succeeds;
  - the README is unchanged;
  - the `.gitignore` keeps its lines and gains moarch-web's missing ones;
  - an identical existing file is not a conflict.
- **AC8** (fast): `init x --all` with no `--framework`, and `init x` with no
  terminal and no `--framework`, exit 1 with a message naming
  `--framework vite|start|next`, and write nothing.
- **AC9** (fast): when the tenth file write is made to fail, `init` exits 1
  and no file from that run remains.
- **AC10** (scaffold): after `init` with install, `.moarch-web.yaml` holds the
  name, framework, ticked options, an empty feature list,
  `generated_with: 0.1.0`, and a hash for every catalog file. It holds none
  for `openapi.json`, the generated client, `routeTree.gen.ts` or `.env`.
  `doctor` then reports no failures.
- **AC11** (scaffold): with the registry unreachable, `init` exits 1, every
  file plus `.env` and `.moarch-web.yaml` are on disk, and the message names
  `moarch-web doctor --fix`. With the registry reachable again,
  `doctor --fix` exits 0, then `doctor` reports no failures and `pnpm check`
  exits 0.
- **AC12** (fast, with git and pnpm stubbed):
  - outside a repository, `init` runs `git init`;
  - inside one, it runs neither `git init` nor `lefthook install`, and prints
    the workflow warning;
  - with git missing, it prints a warning and exits 0.
- **AC13** (fast): `init --no-install` writes the files, `.env` and
  `.moarch-web.yaml`, and starts no process other than `git`.
- **AC14** (project tests, every framework): the status panel shows each of
  these for its condition:
  - Loading while waiting;
  - Ready for 200 `ok`;
  - Not ready listing `database` for 503
    `{"status":"unavailable","database":"unreachable"}`, with no retry;
  - Not available for 404;
  - Unreachable with a request ID for a network error, a 500, an HTML 502,
    and a 200 with an unexpected body;
  - "You're offline" when offline.
- **AC15** (project tests): one call keeps one `X-Request-ID` across its
  retries. Two retries of one write send the same `Idempotency-Key`, and two
  separate writes send different ones. A GET answered 503 is retried twice.
  A write without a key is never retried. TanStack Query's retry is off.
- **AC16** (project tests): each row of the `ApiError` table maps to its
  code: moarch-py's shape; `{"detail":"Not Found"}`; a 422 `detail` list with
  two fields; HTML; a body that fails the schema; no answer; and a timeout.
- **AC17** (scaffold, medium and heavy): the production build is started with
  `API_URL` pointing at a stub server:
  - `/api/v1/ping` and `/health/ready` reach the stub, but `/health` does not;
  - restarted with a second stub's `API_URL`, with no rebuild, it reaches the
    second stub;
  - `/api/../x`, `/api/%2e%2e/x` and `/api/..%2fx` answer 400, and the stub
    receives nothing outside `/api/`;
  - a `Cookie` and an `X-Evil` header never reach the stub;
  - the stub sees `X-Forwarded-For` ending with the client's address;
  - an 11 MB body gets 413;
  - a stopped stub gets 502 `api_unreachable`;
  - a stub slower than `API_TIMEOUT_MS=1000` gets 504 `api_timeout`;
  - all three failures come in the error shape.
- **AC18** (scaffold, light): the light Docker image is built and run against
  the stub:
  - AC17's forwarding cases hold;
  - `index.html` has `Cache-Control: no-cache`;
  - a missing `/assets/x.js` is a 404;
  - the container refuses to start without `API_URL`, naming it.
- **AC19** (scaffold, every framework, light through its image): `/`, a 404,
  a thrown error page, a static asset and a forwarded response all carry:
  - the CSP with the directives above, with no `'unsafe-inline'` or
    `'unsafe-eval'` in `script-src`, and on medium and heavy a nonce that
    differs between two responses;
  - HSTS, nosniff, Referrer-Policy, Permissions-Policy and
    `X-Frame-Options: DENY`.

  The e2e run also logs zero CSP violations.
- **AC20** (scaffold, medium and heavy):
  - a POST to `/api/v1/x` with `Origin: https://evil.example`, with no
    `Origin`, or with `Origin: null` gets 403 `forbidden_origin`, and the stub
    receives nothing;
  - the same POST with `APP_ORIGIN` reaches the stub;
  - adding `X-Forwarded-Host: evil.example` changes neither outcome.
- **AC21** (scaffold, medium and heavy):
  - `pnpm build` succeeds with no `API_URL`;
  - starting the server without `API_URL` exits non-zero with a message
    naming it;
  - importing the server-only config into a browser component makes
    `pnpm build` exit non-zero.
- **AC22** (scaffold, every framework): each of the following alone makes
  `pnpm lint` exit non-zero:
  - `const x: any = 1`;
  - `dangerouslySetInnerHTML`;
  - an import from `src/features/a` into `src/features/b`;
  - an import of a feature from `src/components`;
  - a `ml-4` class;
  - a function, exported or not, with no return type (a callback typed by its
    context is fine).
- **AC23** (scaffold e2e, every framework): with the next route's code
  request aborted, the page reloads once; aborted again within 10 seconds, it
  shows the error page. (Project tests) when the reload guard meets a failed
  code load while offline, it does not reload, shows "You're offline", and
  reloads when back online. See Decisions: the routers navigate first.
- **AC24** (scaffold e2e, every framework, production build):
  - an unknown route shows the not-found page, with status 404 on medium and
    heavy and 200 on light;
  - a thrown error shows the error page with its reference and no stack
    trace.
- **AC25** (scaffold, every framework): in a project whose `openapi.json`
  holds GET and POST `/api/v1/orders` tagged `Orders`, `create feature orders`
  writes the route, the feature folder with `api/`, the test, the MSW handler
  and the nav link. `pnpm check` and `pnpm build` then exit 0, and the
  feature's test shows the example order.
- **AC26** (scaffold): `create feature reports`, with no operation tagged
  `Reports`, writes the page with no `api/` folder and prints that no
  operations were tagged `reports`. `pnpm check` exits 0.
- **AC27** (fast): `create feature` exits 1 and writes nothing for:
  - the names `Orders`, `api`, `health` and `assets`;
  - an existing feature;
  - a folder with no `.moarch-web.yaml`, or with an unreadable one;
  - a missing or invalid `openapi.json`;
  - a deleted nav anchor. Its message names the file, the anchor and the line
    to restore.
- **AC28** (fast): with an `openapi.json` whose tag, operation ID and
  description contain `*/`, a backtick, `${`, quotes and a newline:
  - the feature's files parse with the TypeScript compiler;
  - those strings appear only inside string literals;
  - an operation whose derived name is invalid is skipped, with a warning.
- **AC29** (fast, on a fixture project linked to moarch-web's own Prettier
  and Tailwind plugin), with a changed template, `update`:
  - refreshes an untouched file;
  - lists an edited file with a changed template as needs review, leaves it
    unwritten, writes the refreshable files, and exits 1;
  - with `--force <name>`, overwrites only that file;
  - leaves an edited file with an unchanged template alone;
  - lists a new file, which `update <name>` then adds, or lists as a conflict
    when its path is taken;
  - lists a file no longer generated;
  - lists an owner-deleted file;
  - writes nothing with `--dry-run`, prints a diff with `--diff <name>`, and
    prints every name and group with `--list`;
  - never writes the files it must leave alone;
  - refuses with a newer manifest, an unreadable manifest, or no
    `node_modules`.
- **AC30**: `doctor` reports every finding in its table when that problem is
  set up on a fixture (fast). `--fix` resolves the install, generated-client
  and missing-package findings and leaves the others listed, with exit 1
  (scaffold).
- **AC31** (fast; the hook run is scaffold): in the generated project:
  - `.claude/settings.json` parses, allows `pnpm check` without a prompt, and
    denies reading `.env`, `.env.local` and `.env.*.local`, but not
    `.env.example`;
  - it denies editing `src/lib/api/generated/**`, `routeTree.gen.ts` and
    `.moarch-web.yaml`;
  - its after-edit hook is `node .claude/hooks/format-edited-file.mjs`, which
    leaves an unformatted file formatted and lint-fixed;
  - every skill's frontmatter and `.gemini/settings.json` parse;
  - `.vscode/settings.json` sets Prettier as the formatter, format on save,
    and ESLint fixes on save.
- **AC32** (scaffold):
  - `pnpm api:check` exits 0 on a fresh project, and non-zero after one
    generated client file is edited by hand;
  - `pnpm api:pull`, with `API_URL` pointing at a stub, writes the stub's
    `/openapi.json` into `openapi.json`.
- **AC33**: in the moarch-web repo, `pnpm check` exits 0, and CI runs it on
  Ubuntu and Windows plus the scaffold suite. The upstream watch compares
  upstream now with the stored snapshot of upstream (fast):
  - it reports exactly the file that differs from the snapshot;
  - it reports nothing for an identical one;
  - it never compares upstream with moarch-web's own templates.
- **AC34** (project tests, medium and heavy):
  `<LocalTime iso="2026-01-01T12:00:00Z">` renders
  `<time dateTime="2026-01-01T12:00:00Z">` on the server and the browser's
  local time after hydration, with no hydration warning.
- **AC35** (scaffold, Windows): `init` in a parent folder whose path
  contains a space and an `&` succeeds, and the project's `pnpm check` exits 0.
- **AC36**: nothing contains `any`, and every function declares its
  parameter and return types (a callback typed by its context is fine). This
  covers moarch-web's own source and every rendered project, including the
  vendored shadcn/ui components. It excludes only hey-api's output and
  `routeTree.gen.ts`, which are generated. Enforced by AC33's lint and AC22.

## Out of scope

- **Sign-in**, and everything Reed raised for it:
  - where the session lives: tokens on the web server behind an HttpOnly
    cookie (RFC 10017's backend-for-frontend) versus in browser memory;
  - **one refresh at a time**. Two tabs refreshing with the same single-use
    refresh token make moarch-py revoke the session. The fix is a Web Lock
    around the refresh, re-reading the token inside the lock and sharing the
    new one over BroadcastChannel, plus one refresh in flight per session on
    the web server;
  - auth checked again in every server function and handler, and the
    same-site-only `?next=` redirect.

  0.1.0 only leaves the anchored session slot.
- **Presets** (kinds of app) and **product options**: languages (including
  whether URLs carry a `[locale]` segment, which moves every route if added
  later), dark mode, Sentry, analytics, a PWA, an AI chat with streamed
  answers, a Zustand store generator, and a static-page CSP mode for heavy.
- `create ui shadcn` (adding shadcn/ui later), `release bump`, publishing to
  npm, and unticking an option later.
- Moving a project to another framework (ADR 0002).
- An Origin check on light. It has no web server, and with no cookies yet
  there is nothing to forge.
- Host-specific configs beyond Docker (Vercel, Netlify, Cloudflare).
- **The moarch-py changes**, each its own change on the moarch-py line:
  1. **Trusted proxies.** Trust `X-Forwarded-For` only from the addresses in
     `FORWARDED_ALLOW_IPS`, instead of `*`. Until then, the forwarded address
     can be faked, as it can today for anyone reaching the API directly.
     Needed before a moarch-web app and a moarch-py API are deployed together.
  2. **Readable operation IDs**, through `generate_unique_id_function`.
  3. **Write the manifest before `uv add`.**
  4. **One error shape.** Answer validation errors and `HTTPException`s in
     the same `{"error":{code,message}}` shape. The client handles both
     shapes either way.

## Shape

A new repository, `c:\Mo\projects\tools\moarch-web` (GitHub
`SuperMoooo/moarch-web`, npm `moarch-web`, MIT). There is no database and no
schema. The CLI reads and writes files and runs `pnpm`, `git` and `lefthook`
as child processes, through cross-spawn with argument arrays and never a
command string. On Windows, `pnpm.cmd` otherwise needs a shell. Decisions
behind the shape are in `docs/adr/0001` to `0007`.

### The CLI (TypeScript, strict, Node ≥ 24, pnpm)

Ported in design from moarch-py: `cli.py` → `commands.py` → `scaffold.py` →
`render.py` + `catalog.py`.

```
src/
  cli.ts                commander: init, create feature, update, doctor; --version, --help
  commands/             init.ts, create-feature.ts, update.ts, doctor.ts — the only code with side effects
  scaffold.ts           pure: options → FilePlan (path → content, plus anchor edits)
  file-plan.ts          conflict check (identical = fine, .gitignore appended, README kept),
                        write with rollback, anchor insert (idempotent), AnchorNotFoundError
  render.ts             Eta, auto-escaping off; a missing variable fails the render;
                        one helper escapes untrusted text into string literals
  catalog.ts            every file init writes: slug, path, template, group, when, packages it needs
  options.ts            Framework, checklist options, ProjectOptions
  frameworks.ts         per-framework paths (src/routes vs src/app) and route-file shapes
  package-versions.ts   reviewed ^major ranges; exact pins for Prettier, its Tailwind plugin,
                        pnpm (packageManager) and Node
  version-floors.ts     known-vulnerability floors that doctor checks, per advisory
  naming.ts             project and feature name rules, case conversions
  openapi.ts            reads openapi.json: validity, operations by tag, hey-api's names,
                        listable GETs, example items from schemas
  manifest.ts           .moarch-web.yaml: name, framework, options, features, generated_with,
                        version, hashes (line endings normalised, sorted, one per line)
  refresh.ts            pure: classify each file for update
  doctor.ts             pure: read the project, return findings, each with a kind and an optional fix
  processes.ts          cross-spawn runners for pnpm, git, lefthook, prettier
  terminal.ts           @clack/prompts wizard, output
templates/              Eta templates: common/, vite/, start/, next/, ui-shadcn/, ui-plain/,
                        feature/, ai/, ci/, docker/
upstream/               the stored snapshot of upstream (create-vite, tanstack create,
                        create-next-app, shadcn) from the last review
tests/                  fast suite (vitest); tests/scaffold/ the scaffold suite (tagged, CI)
scripts/upstream-watch.ts   + .github/workflows/upstream-watch.yml (weekly and by hand; opens an issue)
.github/workflows/ci.yml    pnpm check on Ubuntu and Windows; scaffold suite on Ubuntu (all) and Windows (light)
AGENTS.md  CLAUDE.md  GLOSSARY.md  README.md  CHANGELOG.md  LICENSE  docs/adr/  docs/shield/
.agents/skills/{add-template,try-scaffold,make-readable,explain}/ + .claude/skills/ pointers
```

Tools: commander, @clack/prompts, eta, yaml, cross-spawn, vitest, tsdown,
typescript-eslint, Prettier.

### A generated project

Always written:

```
package.json            scripts: dev build start routes test typecheck lint format format:check
                        check api:pull api:generate api:check (+ e2e with that option);
                        packageManager pnpm@<exact>; engines.node
pnpm-workspace.yaml     minimumReleaseAge; allowBuilds = exactly the packages whose build scripts
                        the install needs (the scaffold suite fails on an unapproved build)
.nvmrc  .gitattributes  tsconfig.json  eslint.config.ts  .prettierrc  .prettierignore
.editorconfig  .gitignore  .env.example (+ .env, not in the manifest)
openapi.json            starter: moarch-py's /health and /health/ready
openapi-ts.config.ts    hey-api: typed SDK, TanStack Query options, Zod schemas
src/
  config/               env schema, server-only part guarded per framework
  lib/api/              client.ts (calls, IDs, retry policy, response validation), api-error.ts,
                        generated/ (hey-api output; committed, lint/format-ignored, agents denied)
  lib/query-client.ts   TanStack Query with retry off
  components/ui/        shadcn/ui (vendored, adjusted to the lint rules) or the plain kit,
                        same names and props
  components/layout/    app shell; nav-links.ts with // moarch:nav inside its array
  components/errors/    error page with its reference, chunk-load reload guard
  components/local-time.tsx
  features/api-status/  the home page's status panel
  testing/              vitest setup, MSW server, handlers/index.ts with
                        // moarch:handler-imports and // moarch:handlers
vitest.config.ts  README.md  docs/{ARCHITECTURE,SECURITY,DEPLOY}.md
.vscode/{settings,extensions}.json
light: nginx.conf.template + docker-entrypoint check of API_URL (always; the Dockerfile packages them)
```

`README.md` states the browser floor (Safari 16.4, Chrome 111, Firefox 128).
`docs/SECURITY.md` explains the baseline, the CSP and its per-request
rendering, and `minimumReleaseAgeExclude` for urgent patches.

Written by each checklist option:

| Option | Files |
| --- | --- |
| GitHub Actions CI | `.github/workflows/ci.yml`: `pnpm check`, build, e2e (with that option), `api:check`, `pnpm audit --audit-level high`, dependency review on public repositories only |
| Dockerfile | `Dockerfile`, `.dockerignore`; health check requests `/` |
| Git hooks | `lefthook.yml`: format and lint-fix staged files before a commit; typecheck before a push |
| AI agent guide | `AGENTS.md`, `CLAUDE.md`, `.agents/skills/` with `.claude/skills/` pointers, `.claude/settings.json`, `.claude/hooks/format-edited-file.mjs`, `.gemini/settings.json` |
| End-to-end tests | `playwright.config.ts`, `e2e/`, the `e2e` script |
| shadcn/ui | the vendored components and `components.json`; without it, the plain kit |

Per framework:

| | Light (`vite`) | Medium (`start`) | Heavy (`next`) |
| --- | --- | --- | --- |
| Routes | `src/routes/`, plus `routeTree.gen.ts` (committed, not in the manifest) | `src/routes/` and `routeTree.gen.ts` | `src/app/` (App Router) |
| Entry | `index.html`, `src/main.tsx` | `src/router.tsx`, `src/start.ts` | `src/app/layout.tsx` |
| Middleware chain | none | request middleware in `src/start.ts` | `src/proxy.ts` |
| Forwarding in production | `nginx.conf.template` (envsubst `API_URL`) | server routes `src/routes/api/$.ts`, `src/routes/health/ready.ts` | route handlers `src/app/api/[...path]/route.ts`, `src/app/health/ready/route.ts` |
| Forwarding in dev | Vite `server.proxy` (`^/api/`, `^/health/ready$`) | the same server routes | the same route handlers |
| Server-side API calls | none | `API_URL` in server functions | `API_URL` in server components, `server-only` |
| Docker | build, then nginx | Node (`server.ts` on srvx) | Node (`server.ts`, Next's custom-server API), `deploymentId` |

`create feature` writes:
- `src/routes/<name>/index.tsx` (light and medium) or `src/app/<name>/page.tsx`
  (heavy);
- `src/features/<name>/`: `components/<name>-page.tsx`, its test, and
  `api/<name>-queries.ts` when operations matched;
- `src/testing/handlers/<name>.ts`;
- lines at `// moarch:nav`, `// moarch:handler-imports` and
  `// moarch:handlers`.

## Decisions

- **Name and home:** `moarch-web`, its own repo next to the siblings, published to npm (round 1 Q1).
- **The CLI:** TypeScript on Node with Eta templates (ADR 0001).
- **Framework:** chosen once and recorded; `--preset` keeps the siblings' meaning (ADR 0002).
- **The three frameworks:** light is Vite + TanStack Router, medium is TanStack Start, heavy is Next.js 16, all TypeScript (ADR 0004).
- **The API:** separate, with a client generated by hey-api from the committed API description (ADR 0003).
- **Browser calls:** only through the app's own `/api/` and `/health/ready` (ADR 0006).
- **Templates:** moarch-web's own; never the official initializers (ADR 0007). The upstream watch compares upstream with a stored snapshot of upstream, so moarch-web's own adjustments never show up as noise.
- **Versions:** a reviewed table of `^major` ranges, plus exact pins for pnpm, Node, Prettier and its Tailwind plugin. Projects use pnpm only.
- **Security baseline:** always on (ADR 0005). Its sign-in parts wait for the sign-in trip.
- **Business area:** a feature (`create feature`).
- **Feature folders:** feature-first, as in bulletproof-react. Features never import each other, and shared code never imports features; ESLint enforces both. No barrel files.
- **Lint and format:** strict TypeScript, typescript-eslint `strictTypeChecked`, no `any`, return types on every function (callbacks typed by context excepted), `--max-warnings 0`, Prettier with the Tailwind sorter, `pnpm check` as "done". The editor, git hooks, CI and agents (settings, an after-edit hook in Node, skills) all run the same rules.
- **shadcn/ui:** a checklist option, ticked by default. Its vendored copy is adjusted to pass every lint rule (return types, direction-neutral classes); `chart` is not in the base set. Without it, plain components keep the same names and props.
- **CSP on medium and heavy:** a per-response nonce, which makes every page render per request; no static generation or CDN-cached HTML in 0.1.0. A static-page mode is a later option.
- **The user's real address:** forwarders append it to `X-Forwarded-For`. Otherwise moarch-py's rate limit, which counts every path except `/health` per client IP, would make all users share one budget.
- **The status panel** fetches in the browser and calls the client by path, so a renamed or missing readiness endpoint cannot break the build.
- **Retries:** one policy, in the API client, so a call keeps its request ID and idempotency key across retries.
- **Manifest before install:** `.moarch-web.yaml` is written before the install, so a failed step is repaired by `doctor --fix` (Reed).
- **Deploys:** a stale tab reloads once on a failed code load; Next gets a `deploymentId` (Reed).
- **Styles and times:** direction-neutral Tailwind utilities only, enforced by lint, and `<LocalTime>` for times rendered on the server (Reed).
- **No guessed framework:** `init` stops instead of guessing.
- **Reserved feature names:** `api`, `health` and `assets` are refused.
- **No `init --force`:** a conflicting file stops `init`, after identical files and a fresh repository's README and `.gitignore` are allowed for.
- **A deleted generated file stays deleted** (as in the Flutter moarch). `doctor` notes it, and `update <name>` restores it.
- **Feature files are left alone:** `update` never refreshes them, nor the files `create` adds lines to (as in moarch-py's ADR 0009).
- **Heavy runs on its own `server.ts`, not Next's standalone output** (asked while building, 2026-12-01). Next fills `X-Forwarded-For` with the socket address only when the client sent none, and gives app code no other way to read it, so standalone would let a client hide its address from the API's rate limit. `server.ts` starts Next through its custom-server API and appends the socket address first. The image ships production `node_modules` instead of the standalone folder.
- **AC23's offline case is proved by the project's unit test, not e2e** (asked while building, 2026-12-01). In a real browser, neither router lets a failed load reach the guard while offline. TanStack Router's `lazyRouteComponent` reloads the page once by itself, in render, whatever the connection. Next falls back to a full browser navigation when it cannot fetch the next page's data. Either way, the tab lands on the browser's offline page. The guard's offline wait still covers errors that do reach it, and its unit test proves it.
- **Medium runs on its own `server.ts` on srvx** (decided while building, 2026-12-01; approved by the user, 2026-12-02): Start's Node adapter, Nitro 3, is still a release candidate; srvx is stable and already one of Start's dependencies.
- **`create feature` records a feature's name, not its files' hashes** (decided while building; approved by the user, 2026-12-02). `update` never refreshes feature files, and a hashed path outside the catalog would show up in `update` as "no longer generated".
- **`create feature` skips operations outside `/api/`, with a warning** (decided while building; approved by the user, 2026-12-02). The browser reaches the API only through the app's `/api/…` (ADR 0006), so a hook for `/orders` could never answer.
- **Example answers give a formatted string a value of its format** (decided while building; approved by the user, 2026-12-02). The generated client checks answers against the schema with Zod, so `"example"` in a `date-time` field would fail the page's own test.
- **`/api/../x` under `next dev` answers Next's 404 page, not 400** (decided while building; approved by the user, 2026-12-02). Next resolves `..` before any app code runs in dev, and offers no hook ahead of it. Nothing reaches the API, and production (heavy's `server.ts`) answers 400.
- **The agent hook's JSDoc types meet "every function declares its types"** (asked after Vision's review, 2026-12-02). `.claude/hooks/format-edited-file.mjs` is plain JavaScript so Node runs it without a build; its JSDoc `@returns` are checked by `tsc` (`checkJs`). ESLint's `explicit-function-return-type` is off for that one file only.
- **A name hey-api reserves gets hey-api's trailing underscore** (asked after Ultron's round 2, 2026-12-02; U19). hey-api 0.99 renames a function whose name is a JavaScript or TypeScript keyword, or a browser, JavaScript or Node global: `history` becomes `history_`, `delete` becomes `delete_`. `create feature` follows it, so these operations get hooks (`useHistory`, `useDelete`) instead of being skipped. Until then, keywords such as `delete` and `class` were skipped as not valid identifiers.

## Risk

Ultron: **yes**. Input reaches the shell, the file system and pages:

- **Names and paths from the command line** reach folders, files and `pnpm`,
  `git` and `lefthook`. Attacks: path traversal, and shell injection through
  `cmd.exe` on Windows.
- **The API description is untrusted.** Its tags, operation IDs and
  descriptions flow into generated TypeScript. Attack: code injection through
  `create feature`.
- **The forwarding routes** take a path and headers from the browser. Attacks:
  - path traversal out of `/api/`;
  - changing the target host;
  - header smuggling or passing extra headers;
  - faking `X-Forwarded-For`;
  - body size and slow-response exhaustion.
- **The Origin check:** getting around it with a missing or `null` Origin, or
  with `X-Forwarded-Host`.
- **The security baseline is the product.** Attacks:
  - a CSP nonce reused between responses;
  - `unsafe-inline` or `unsafe-eval` left in `script-src`;
  - headers missing on errors, 404s, static files or forwarded responses;
  - server-only config reaching the browser bundle;
  - `/health/ready` showing the API's dependency status to anyone (accepted:
    it is the home page's purpose, and the API already shows it).
- **Supply chain:** dependency build scripts, version floors, and
  `minimumReleaseAge` delaying an urgent patch.

No authentication, payments or stored user data in 0.1.0.

## Tasks

1. **Repo skeleton.**
   - `package.json` (bin `moarch-web`, version 0.1.0), strict tsconfig,
     ESLint and Prettier with the rules from Decisions, Vitest, tsdown;
   - a commander CLI answering `--version` and `--help`;
   - CI running `pnpm check` on Ubuntu and Windows;
   - AGENTS.md, CLAUDE.md, README stub, CHANGELOG 0.1.0, MIT LICENSE.

   (covers AC33, AC36)
2. **Names and options.** Project and feature name rules (including Windows
   device names and dependency names), `Framework`, the six checklist options
   and `ProjectOptions`. (covers AC6, AC27)
3. **File plan and rendering.**
   - Eta rendering that fails on a missing variable, with auto-escaping off
     and the escaping helper;
   - a pure `FilePlan`, and the conflict rules (identical, `.gitignore`,
     README);
   - writing with rollback;
   - anchor insert with `AnchorNotFoundError`;
   - cross-spawn process runners.

   (covers AC7, AC9, AC27, AC28, AC35)
4. **Package versions and version floors.** The two tables, with the exact
   pins. (covers AC2, AC30)
5. **Shared templates.**
   - config files, `pnpm-workspace.yaml`, `.gitattributes`, typed env;
   - the generated project's `eslint.config.ts` with every rule from
     Decisions (feature boundaries, direction-neutral classes, no `any`,
     return types, no `dangerouslySetInnerHTML`), and Prettier;
   - the API client (IDs, retry policy, response validation, `ApiError`
     table) and the query client;
   - layout and nav links, error page and references, the reload guard,
     `LocalTime`;
   - the api-status feature;
   - MSW setup with its anchors;
   - starter `openapi.json` and hey-api config;
   - `.vscode`;
   - docs.

   (covers AC4, AC14, AC15, AC16, AC22, AC34)
6. **UI kits.** shadcn/ui vendored from a pinned version, adjusted to the
   lint rules, with `components.json`; and the plain kit with the same names
   and props. (covers AC3, AC4, AC36)
7. **Light templates.**
   - Vite config with the dev forwarding and the dev CSP;
   - TanStack Router routes;
   - nginx template with the headers, caching, forwarding and limits;
   - the container entrypoint check;
   - Dockerfile.

   (covers AC2, AC18, AC19, AC23, AC24)
8. **Medium templates.**
   - TanStack Start router and routes;
   - request middleware: request ID, headers with a nonce, Origin check,
     session-slot anchor;
   - the forwarding server routes;
   - the server-only config guard, Dockerfile.

   (covers AC2, AC17, AC19, AC20, AC21, AC23, AC24)
9. **Heavy templates.**
   - Next App Router pages: layout, home, not-found, error, global-error;
   - `proxy.ts` with the same chain;
   - the forwarding route handlers;
   - `server-only` config, `next.config.ts` (`deploymentId`), `server.ts`,
     Dockerfile.

   (covers AC2, AC17, AC19, AC20, AC21, AC23, AC24)
10. **Checklist-option templates.**
    - CI (check, build, e2e, `api:check`, audit, dependency review);
    - Dockerfiles on or off;
    - lefthook;
    - the AI agent guide: AGENTS.md, CLAUDE.md, skills,
      `.claude/settings.json`, the Node after-edit hook, `.gemini`;
    - Playwright.

    (covers AC4, AC31, AC32)
11. **Catalog and manifest.** Every file as a catalog entry with the packages
    it needs, and `.moarch-web.yaml` read and write: sorted, with name and
    features. (covers AC10)
12. **`init`.**
    - wizard and flags, `--dry-run`, `--no-install`;
    - write, `.env`, manifest, git, then install, `api:generate`, `routes`,
      lefthook, format, re-record;
    - existing-repository handling, the failure paths.

    (covers AC1, AC5, AC6, AC7, AC8, AC9, AC10, AC11, AC12, AC13)
13. **`create feature`.**
    - reading the API description: validity, tags, hey-api names, listable
      GETs, example items;
    - escaping untrusted text;
    - per-framework templates, anchors, refusals, the post-write steps.

    (covers AC25, AC26, AC27, AC28)
14. **`update`.** Pure classification, every table row, `--list`, `--diff`,
    `--dry-run`, `--force` scoping, the files left alone, the missing-package
    notice, the refusals. (covers AC29)
15. **`doctor [--fix]`.** Every finding in its table, its kind, and the
    fixes. (covers AC10, AC11, AC30)
16. **The scaffold suite.** For each framework: generate, install, then
    - check, build, e2e, and the all-unticked combination;
    - the lint tests that must fail;
    - forwarding, header, Origin and config tests against a stub API;
    - the light Docker image;
    - `api:check`, `api:pull` and `create feature`;
    - the Windows run.

    (covers AC2, AC3, AC11, AC17–AC26, AC30, AC32, AC35)
17. **The upstream watch.** The snapshot in `upstream/`, the comparison
    script and its tests, and the weekly workflow that opens an issue.
    (covers AC33)
18. **The repo's own guide.** Skills (add-template, try-scaffold,
    make-readable, explain) with `.claude/skills` pointers, and the full
    README: install, commands, what it generates, the frameworks table.
