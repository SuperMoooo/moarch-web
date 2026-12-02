# moarch-web

Scaffold and grow React web apps on Tailwind and TypeScript, in one of three
frameworks, all with the same conventions. It is the web sibling of the
Flutter `moarch` and the FastAPI `moarch-py`, and uses the same commands:
`init`, `create`, `update`, `doctor`.

A generated project is ready to ship. It has:

- strict TypeScript and lint rules, with `pnpm check` as the meaning of
  "done";
- a typed API client generated from the API's OpenAPI description;
- a forwarder, so the browser only ever calls its own origin;
- security headers and a Content-Security-Policy on every response;
- tests, CI, a Dockerfile, git hooks, and a guide for coding agents.

## Install

You need Node 24 or later and pnpm 11. Run `corepack enable pnpm` if
`pnpm --version` finds nothing.

```bash
pnpm dlx moarch-web init shop        # run once, without installing
pnpm add --global moarch-web         # or install the command
```

## Commands

| Command                                                                   | What it does                                                                                                                                       |
| ------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `moarch-web init [name]`                                                  | Asks how big the app is and what to generate, then writes the project, installs it, generates the API client, and formats everything.              |
| `moarch-web create feature <name> [-p <project>] [--dry-run]`             | Adds a business area: a route, a page with its test, query hooks for the operations tagged `<name>` in `openapi.json`, a mock handler, a nav link. |
| `moarch-web update [name\|group] [--list] [--diff] [--dry-run] [--force]` | Brings generated files up to this version's templates. It never overwrites a file you edited unless you pass `--force`.                            |
| `moarch-web doctor [--fix]`                                               | Finds what is wrong with a project; `--fix` repairs what needs no decision.                                                                        |

`init` takes:

- `--framework vite|start|next`, which skips the first question;
- `--all`, which takes every default without asking (it still needs
  `--framework`);
- `--dry-run`, which prints every file and package and writes nothing;
- `--no-install`, which writes the files and stops before pnpm.

A project name uses lowercase letters, digits and single hyphens, starts with
a letter, and is at most 50 characters.

When a step after the files are written fails (pnpm missing, no network),
the files stay. Run `moarch-web doctor --fix` in the project to finish.

## The frameworks

|                          | Light (`vite`)                | Medium (`start`)                  | Heavy (`next`)                                   |
| ------------------------ | ----------------------------- | --------------------------------- | ------------------------------------------------ |
| Built on                 | Vite + TanStack Router        | TanStack Start                    | Next.js (App Router)                             |
| For                      | apps behind a login           | public pages that need SEO        | large public products                            |
| Rendering                | in the browser                | on the server, then hydrated      | on the server, then hydrated                     |
| Routes                   | `src/routes/`                 | `src/routes/`                     | `src/app/`                                       |
| Forwarding in production | nginx (`nginx.conf.template`) | server routes                     | route handlers                                   |
| Forwarding in dev        | Vite's proxy                  | the same server routes            | the same route handlers                          |
| Content-Security-Policy  | `script-src 'self'`           | a new nonce per response          | a new nonce per response                         |
| Docker image             | build, then nginx             | Node, running `server.ts` on srvx | Node, running `server.ts` with Next's server API |

All three share React, Tailwind, TanStack Query, Zod, a hey-api client,
Vitest with MSW, and Playwright. Pick the framework once: `init` records it,
and moving to another one means a new project.

## What it generates

Always written:

- `package.json`, whose scripts are `dev`, `build`, `start`, `check`,
  `test`, `lint`, `typecheck`, `format`, `api:pull`, `api:generate` and
  `api:check`;
- `pnpm-workspace.yaml`, which waits a day before installing a new release;
- the configuration for TypeScript, ESLint, Prettier and the editor;
- `openapi.json` and the generated client in `src/lib/api/generated/`;
- `src/`: the configuration schema, the API client and its errors, the app
  shell, the error and not-found pages, a status panel for the API, and the
  test setup;
- `docs/ARCHITECTURE.md`, `docs/SECURITY.md` and `docs/DEPLOY.md`;
- `.moarch-web.yaml`, the manifest `update` and `doctor` read.

The checklist, with every option ticked to begin with:

| Option            | Files                                                                                                   |
| ----------------- | ------------------------------------------------------------------------------------------------------- |
| GitHub Actions CI | `.github/workflows/ci.yml`: check, build, e2e, `api:check`, `pnpm audit`, dependency review             |
| Dockerfile        | `Dockerfile`, `.dockerignore`                                                                           |
| Git hooks         | `lefthook.yml`: format and lint-fix before a commit, typecheck before a push                            |
| AI agent guide    | `AGENTS.md`, `CLAUDE.md`, skills, Claude Code and Gemini CLI settings, a hook that formats edited files |
| End-to-end tests  | `playwright.config.ts`, `e2e/`                                                                          |
| shadcn/ui         | the shadcn/ui components; without it, a plain kit with the same names and props                         |

A generated app supports Safari 16.4, Chrome 111 and Firefox 128 or later.

## Working on moarch-web

```bash
pnpm install
pnpm check                # typecheck, lint, format check, fast suite
pnpm test:scaffold        # real projects: slow, needs the network
node src/main.ts --help   # this checkout's CLI
```

`AGENTS.md` describes the architecture and the rules for templates. The step-by-step guides are
in `.agents/skills/`.

## License

MIT
