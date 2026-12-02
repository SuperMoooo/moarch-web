---
name: explain
description: "Explain what the moarch-web CLI does, step by step, and teach the TypeScript and libraries behind it with this repo's own code as the example: traces a command from the terminal through cli.ts, src/commands/, scaffold.ts and the templates to the files on disk, names each concept with a short explanation and a link to the official docs, and ends with a way to see it happen. Use when asked how something works, why it is written that way, what happens when…, or to learn TypeScript, Node, commander, Eta or pnpm."
---

# Explain the code and teach what is behind it

The user should leave knowing **what happens, in what order, and why**, and
need you a little less next time. Do not change code while explaining unless
asked. If the code itself is what makes it hard to follow, offer
`make-readable`.

## 1. Answer first, then show the path

Start with one or two plain sentences. Then give the path through the files
in the order it runs, numbered, quoting the lines that matter as `path:line`.

Each command starts at `cli.ts` → `buildProgram`.

**`moarch-web init shop`** (`commands/init.ts` → `runInit`)

1. Check the name (`naming.ts`).
2. Choose the framework and options, from flags or `terminal.ts`.
3. Plan the files: `scaffold.planProject`, which renders each catalog entry
   with `render.ts`.
4. Check the plan for conflicts (`file-plan.ts`), then write it, rolling back
   on failure.
5. Write `.env`, then `.moarch-web.yaml` (`manifest.ts`), then run `git init`.
6. Run `setupSteps` (`project-steps.ts`): install, `api:generate`, routes,
   lefthook, Prettier.
7. Record the hashes again, now that Prettier has formatted the files.

**`moarch-web create feature orders`** (`commands/create-feature.ts` →
`runCreateFeature`)

1. Read the manifest.
2. Read the API description (`openapi.ts` → `readOpenApi`) and pick the
   operations tagged with the feature (`operationsTagged`).
3. Plan the feature (`feature.ts` → `planFeature`): the new files, plus the
   lines inserted at the anchors.
4. Check the plan, write it, and record the feature in the manifest.
5. Run `pnpm api:generate`, routes, and Prettier.

**`moarch-web update`** (`commands/update.ts` → `runUpdate`)

1. Render the catalog (`scaffold.renderCatalog`, no disk).
2. Format the result with the project's own Prettier
   (`project-prettier.ts`).
3. Classify each file (`refresh.ts` → `classifyFiles`).
4. Write what is safe to write, then record the hashes.
5. Exit 1 while anything needs review.

**`moarch-web doctor --fix`** (`commands/doctor.ts` → `runDoctor`)

1. Gather the facts: package.json, the lockfile, `pnpm --version`,
   `api:check`, `node_modules`.
2. Judge them: `doctor.ts` → `inspectProject` returns the findings.
3. Repair what can be repaired: `pnpm add`, install, `api:generate`.
4. Check again, and report.

**When something goes wrong:**

- A file conflicts: `checkPlan` lists it before anything is written, and the
  command exits 1.
- An anchor is missing: `AnchorNotFoundError` names the file and the line to
  restore.

**Inside a generated project**, a browser call to `/api/v1/orders` goes:

1. `src/lib/api/client.ts` (`callApi`: the request ID, retries, `ApiError`);
2. the forwarder, which is:
   - light: the Vite proxy, or nginx in Docker;
   - medium: `src/routes/api/$.ts`;
   - heavy: `src/app/api/[...path]/route.ts`;
3. `src/server/forward-to-api.ts`, which uses the rules in
   `src/server/forwarding.ts`;
4. the API.

Draw anything with more than three steps.

## 2. Name every concept you pass

The first time a concept comes up, give one plain sentence, why it is used
here, and the link. Skip what the user already knows.

| Concept                            | In one sentence                                                                                                  | Read more                                                                                                            |
| ---------------------------------- | ---------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| Type stripping                     | Node 24 runs `.ts` files by deleting the types, which is why `node src/main.ts` works with no build.             | [nodejs.org](https://nodejs.org/docs/latest-v24.x/api/typescript.html)                                               |
| `readonly`, `ReadonlyMap`          | Types that cannot be changed after they are made, so a plan or manifest cannot change halfway through a run.     | [typescriptlang.org](https://www.typescriptlang.org/docs/handbook/2/objects.html#readonly-properties)                |
| Union types, narrowing             | `"vite" \| "start" \| "next"`: a value is one of several, and `if`/`switch` tells TypeScript which.              | [typescriptlang.org](https://www.typescriptlang.org/docs/handbook/2/narrowing.html)                                  |
| Type guards (`value is Framework`) | A function that checks a value at run time and tells the compiler what it is.                                    | [typescriptlang.org](https://www.typescriptlang.org/docs/handbook/2/narrowing.html#using-type-predicates)            |
| `async` / `await`                  | Waiting for a process or a file without blocking; every command returns a `Promise` of its exit code.            | [developer.mozilla.org](https://developer.mozilla.org/en-US/docs/Learn_web_development/Extensions/Async_JS/Promises) |
| commander                          | Turns `init <name> --framework next` into a call with typed options.                                             | [github.com/tj/commander.js](https://github.com/tj/commander.js#readme)                                              |
| Eta templates                      | Text with `<%= it.name %>` and `<% if (…) { %>` blocks, rendered into each file.                                 | [eta.js.org](https://eta.js.org/docs/intro/template-syntax)                                                          |
| cross-spawn                        | Starts `pnpm` safely on Windows too, where `pnpm.cmd` needs a shell that would otherwise split `my app & co`.    | [npmjs.com/package/cross-spawn](https://www.npmjs.com/package/cross-spawn)                                           |
| SHA-256 hashes                     | A fingerprint of a file's content: the same text always gives the same hash, which is how `update` sees an edit. | [nodejs.org](https://nodejs.org/docs/latest-v24.x/api/crypto.html#cryptocreatehashalgorithm-options)                 |
| Vitest `projects`                  | Two test suites in one config: `fast` runs everywhere, `scaffold` makes real projects.                           | [vitest.dev](https://vitest.dev/guide/projects)                                                                      |
| pnpm, `packageManager`             | The package manager the projects use; `packageManager` pins its version and corepack provides it.                | [pnpm.io](https://pnpm.io/package_json#packagemanager)                                                               |
| OpenAPI, hey-api                   | The API's machine-readable description, and the generator that turns it into a typed client.                     | [heyapi.dev](https://heyapi.dev/openapi-ts/get-started)                                                              |
| Content-Security-Policy, nonce     | A header listing which scripts may run. A nonce is a one-time value only the server's own script tags carry.     | [developer.mozilla.org](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CSP)                                |

Tie each concept to _this_ code. Read a library's docs or source before
answering about it. Never guess an API.

## 3. Let them see it happen

- `node src/main.ts init demo --framework start --dry-run` lists every file
  and package, and writes nothing.
- `node -e "import('./src/naming.ts').then(m => console.log(m.checkProjectName('My App')))"`
  prints why a name is refused.
- Add `console.log(plan.files.keys())` in `runInit`, run
  `pnpm test init -t "writes"`, then remove the line.

## 4. Check, then go one step further

End with one short question that checks the key idea, such as "why is the
manifest hashed after Prettier runs, not before?". Then offer the next thing
worth learning.
