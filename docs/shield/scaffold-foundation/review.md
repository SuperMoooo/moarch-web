# moarch-web 0.1.0, the scaffold foundation: review

Date: 2026-12-01. Round 1. Run out of order, at the user's request: Ultron was skipped, so Ultron's round 2 never attacked the fix round.
Verdict: not worthy

Vision ran `pnpm check` himself: tsc, ESLint and Prettier clean, 22 files, 311 tests pass.

## Must fix

- **V1** (spec) Several build decisions change the spec, and none records the user's approval. The approved ones are fine (heavy's own `server.ts`, the AC23 offline case). These are not:
  1. **Feature hashes in the manifest.** Spec `spec.md:304-306`: `create feature` "records the feature and the hashes in the manifest". Build notes `build-notes.md:174-175` and code `src/commands/create-feature.ts:162`: only the name is recorded.
  2. **`/api/../x` under `next dev`.** Spec `spec.md:182-186`: 400 on "all frameworks, dev and production". Build notes `build-notes.md:148-151`: under `next dev` it answers 404.
  3. **Operations outside `/api/` are dropped.** `src/openapi.ts:277-285` skips them. The spec (`spec.md:279-283`) never asks for this.
  4. **Example values for formatted strings.** `src/openapi.ts:449-459` writes format-shaped values. The spec (`spec.md:299-301`) says `"example"`.
  5. **Medium runs on srvx.** Decided while building (`build-notes.md:132-136`) and written into the spec's Decisions (`spec.md:759`) without the user.

  Why it matters: the spec is the contract, and each of these changes it silently. Fix: get each one approved by the user and recorded (with a Stark row wherever spec text changes), or build what the spec says.
- **V2** (correctness) `src/commands/update.ts:304-309`: `update` crashes, and leaves a half-done run, when it restores or adds a file whose folder is missing. It calls `writeFileSync(join(root, file.path), …)` with no parent-folder creation and no rollback. Trigger: `rm -r .vscode`, then `moarch-web update editor`: a raw `ENOENT` stack trace, files already written stay, the manifest is not updated. Breaks AGENTS.md ("a write that fails partway removes every file the run wrote"). Test gap: `tests/update.test.ts:205-215` deletes a file, never its folder. Fix: send update's writes through `FilePlan` / `writePlan`, and add a test that deletes the folder.
- **V3** (correctness) `templates/vite/nginx.conf.template.eta:86`: light's nginx serves a missing asset's 404 as `public, max-age=31536000, immutable` (`add_header … always`). Ultron's S1, EDITH's F1. Trigger: a rolling deploy behind a CDN; the CDN keeps the 404 for a year. Medium already avoids it (`templates/start/server.ts.eta:104`). The red test `tests/scaffold/docker-desktop.test.ts:185-189` stays; the product code goes green. Fix: drop `always` on that line, or set the header only on a 200.
- **V4** (correctness and security) `templates/vite/nginx.conf.template.eta:17-40`: with an https `API_URL`, light's nginx sends no SNI and does not verify the certificate (`proxy_ssl_server_name` and `proxy_ssl_verify` default to off). Ultron's S2, confirmed from the documented defaults. Trigger: any host that requires SNI answers 502 `api_unreachable`; hosts that answer accept any certificate, so the leg is open to a man in the middle. The spec allows an https `API_URL`. Fix: `proxy_ssl_server_name on; proxy_ssl_verify on; proxy_ssl_trusted_certificate /etc/ssl/certs/ca-certificates.crt;`.
- **V5** (correctness) `templates/common/src/server/forward-to-api.ts.eta:183,199`: the `AbortSignal.timeout(timeoutMs)` handed to `fetch` stays armed after the headers arrive, so a forwarded answer that takes longer than `API_TIMEOUT_MS` to stream is cut short, after a 200. The spec defines only "no answer within `API_TIMEOUT_MS`" (504). The same pattern is in the browser client: `templates/common/src/lib/api/transport.ts.eta:86-89`; a body still being read after 15 s rejects in `readJson` (`client.ts.eta:93`) with a raw `TimeoutError`, not an `ApiError` with code `timeout`. Fix: clear the timer once the headers arrive, and turn a timeout during the body read into `ApiError` `timeout`.
- **V6** (gates) `templates/common/eslint.config.ts.eta:146-151`: `explicit-function-return-type` is off for every `**/*.mjs` in every generated project. `build-notes.md:125-127` asks Vision to confirm instead of recording the user's approval. A JSDoc-typed hook checked by `tsc` (`checkJs`) does meet "declares its types", but the glob is far wider than the one file that needs it, so AC22's rule silently stops holding for any `.mjs` a project adds. Fix: narrow the override to `.claude/hooks/format-edited-file.mjs`, and record the user's approval.

## Should fix

- **V7** (correctness) `src/processes.ts:112-117`: the `missing` check scans output for "is not recognized as an internal or external command". Since the U1 fix, `findOnPath` has confirmed the executable exists, so that text can only come from a command inside a pnpm script. On Windows, `pnpm api:generate` with `openapi-ts` missing makes `describeFailure` (`src/commands/project-steps.ts:70-79`) say "pnpm is not installed". Fix: remove the check.
- **V8** (correctness) `templates/vite/nginx.conf.template.eta:68`: the bad-path check runs for every path, not only `/api/`. An app path with an encoded slash such as `/files/a%2Fb` answers JSON 400 `bad_path` in production but works in dev. Fix: apply it only to `/api/` and `/health/ready`.
- **V9** (correctness) `src/refresh.ts:55-60`: after `init` in a fresh GitHub repository, every bare `update` lists the kept `README.md` and the merged `.gitignore` as "Conflict (new in this version…)" and never prints "up to date". The comment at `src/commands/init.ts:151-155` claims otherwise. No test covers update after a welcome-repository init.
- **V10** (correctness) `src/file-plan.ts:77-79`: `readIfExists` (copies in `update.ts` and `doctor.ts`) crashes with a raw `EISDIR` when a folder sits where a planned file goes. Noticed in the build notes and left.
- **V11** (tests) `tests/scaffold/docker-desktop.test.ts:255`: `expect(before).toBeLessThanOrEqual(stub.received.length)` is always true. Assert that the stub received nothing.
- **V12** (tests) `templates/common/src/features/api-status/components/api-status-panel.tsx.eta:94-100`: `refetchInterval`, `refetchOnWindowFocus` and `refetchOnReconnect` are spec behaviour with no test (EDITH's G2).
- **V13** (rules) `src/version-floors.ts:52-53`: the comment says a prerelease "never counts as fixed", but `16.0.10-canary.3` compares equal to `16.0.10`, which counts it as fixed (U11). Compare prereleases below their release, or correct the comment.
- **V14** (rules) `src/commands/update.ts:205-327`: `runUpdate` does about seven jobs. Extract `printDiffs`, `printReport` and `writeRefreshed`.
- **V15** (smell) Possible duplicated code: `readIfExists` (`file-plan.ts:77`, `update.ts:99`, `doctor.ts:42`); `isRecord` / `isObject` (`manifest.ts:79`, `doctor.ts:46`, `openapi.ts:54`); building options from the manifest three times (`feature.ts:151`, `update.ts:69`, `doctor.ts:106`); `SHADCN_COMPONENTS` in `catalog.ts:101` and `scripts/upstream-watch.ts:263`, which must agree.
- **V16** (docs) `docs/adr/0007-own-templates-not-framework-initializers.md:15-17` says the weekly job compares upstream with the templates, which contradicts AC33 and the approved Decisions. The builder noticed it and left it.
- **V17** (correctness, EDITH's F2) `templates/vite/nginx.conf.template.eta:17-40`: nginx's default `proxy_next_upstream` is on, so with several addresses a timed-out GET is retried on the next one: 502 instead of 504, after waiting the timeout once per address. Add `proxy_next_upstream off;`.

## Nits

- **N1.** The spec's Shape lists `src/frameworks.ts`, which does not exist; per-framework paths live in `src/feature.ts:145-149` and the catalog.
- **N2.** The output expression at `src/commands/update.ts:289` is hard to read; a small `describeFile` helper would fix it.
- **N3.** On Windows, the hook at `templates/ai/format-edited-file.mjs.eta:51-52` treats a path on another drive as inside the project, because `relative()` returns an absolute path there.

## Ultron's open findings

The user's "fix none now" covered JARVIS's round 1. These are Vision's recommendations for the next round.

- **U7** (low): can be accepted. The responses without headers are redirects, 405/204 and error JSON, never a document; every kind AC19 lists carries the headers.
- **U8** (low): fix now (should). Pages carrying a nonce need `Cache-Control: private, no-store`, or a shared cache breaks "a new nonce per response". One line in `securityHeadersMiddleware`.
- **U9** (low): fix now (should). `ManifestError` messages echo raw manifest text, so a cloned repo can send OSC 52 or CSI codes to the terminal. `printable()` already exists.
- **U10** (low): can be accepted. It needs a planted symlink, the content written is moarch-web's own, and the names are constrained.
- **U11** (low): fix, see V13. Low risk only because `^16.4.6` never resolves to a canary.
- **U12** (low): can be accepted. Dev and preview only; browser `fetch` bodies carry `Content-Length`.
- **U13** (low): fix now (should). Remove `Bash(pnpm test *)`; the spec needs only `pnpm check`, and the wildcard can leak `.env.local`.
- **U14** (low): accept, with a docs line. Add to the generated SECURITY.md / AGENTS.md that a server function which changes state must use POST.
- **U15** (low): can be accepted. Browsers never send an absolute-form request line.
- **U16** (low): can be accepted. The path comes from app code, and `connect-src 'self'` blocks the off-origin call.
- **U17** (low): fix now (should). The spec says the container refuses an `API_URL` that is not an http(s) URL; `http://api:8000; return 200 pwned` passes and is written into the nginx config.
- **S1**: must fix, V3.
- **S2**: must fix, V4.
- **S3**: can be accepted for 0.1.0, with one line now: add `persist-credentials: false` to checkout in `.github/workflows/upstream-watch.yml`, so the `dlx` initializers cannot read the token.

## What is good

Generation is pure, with plan-then-write; that is why `--dry-run` is exact and AC9's rollback test is real, and the next feature should copy it. Untrusted API text reaches generated code through one escaping helper, and AC28 proves it with a token-level scan of the output. Each Ultron fix arrived with the failing test that proved it. The scaffold suite sends raw paths against real production builds. Most comments explain why and link to the docs they rely on.
