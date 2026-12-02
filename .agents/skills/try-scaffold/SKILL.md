---
name: try-scaffold
description: "Generate real web projects from this moarch-web checkout and check that they install, pass their own check, build and pass e2e, and that the production server forwards requests and sets headers as the spec says. Use after changing a template, before a release, or to reproduce a bug a user reported in a generated project."
---

# Scaffold a real project

The fast suite checks that every combination renders and is formatted. Only a
real project shows that the result installs, type-checks, lints, builds and
runs. Work in a temporary folder, never inside this repository.

## Automated

```bash
pnpm build
MOARCH_WEB_SCAFFOLD_FRAMEWORK=start pnpm test:scaffold    # vite | start | next
```

For the chosen framework, the suite runs four files.

`project.test.ts` runs `init --all` in a folder whose path holds a space and
an `&`, then checks, in order:

1. the manifest, and `doctor`;
2. the after-edit hook;
3. `api:check` and `api:pull`;
4. the lint rules that must fail;
5. `pnpm check`, `pnpm build` and `pnpm e2e`, with the AC23 and AC24 browser
   fixtures;
6. on medium and heavy, the production server: headers, forwarding, Origin,
   the size and time limits, and config;
7. `create feature orders` and `create feature reports`.

The other three files:

- `unticked.test.ts`: a project with every option off.
- `doctor.test.ts`: `init` with the registry unreachable, then
  `doctor --fix`.
- `docker.test.ts`: light's nginx image, on Linux with Docker running.

Each framework takes several minutes. CI runs all three frameworks on Ubuntu,
and light on Windows.

## By hand

```bash
cd "$(mktemp -d)"
node <repo>/src/main.ts init shop --framework next --all
cd shop
pnpm check && pnpm build && pnpm e2e
API_URL=http://localhost:8000 APP_ORIGIN=http://localhost:3000 pnpm start
```

To try a feature, put an API description in `openapi.json`, then run
`node <repo>/src/main.ts create feature orders`.

On Windows, `pnpm install` into `%TEMP%` sometimes fails with `EPERM` while
it hard-links files. Antivirus is scanning them. Run the install again, or run
`moarch-web doctor --fix` in the project.

## Report

For each failure, give the generated file and line, and the template it came
from. Fix the **template**, never the generated file. Then generate the
project again from the start.
