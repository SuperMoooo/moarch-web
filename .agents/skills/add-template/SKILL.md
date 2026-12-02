---
name: add-template
description: "Add a file that moarch-web generates, or a new checklist option for `moarch-web init`, end to end: the Eta template, its catalog entry with `when` and packages, the option, and the tests. Use when a generated project should get a new file, or the wizard should offer a new choice."
---

# Add a generated file or an init option

A template is production code in someone else's project. It must pass that
project's `pnpm check` and `pnpm build`. It must also follow the rules it
teaches:

- no `any`;
- a return type on every function;
- direction-neutral Tailwind classes;
- features never importing each other.

## A new generated file

1. **Template.** Write `templates/<area>/<file>.eta`. The areas are:
   - `common/`: every framework;
   - `vite/`, `start/`, `next/`: one framework each;
   - `tanstack/`: light and medium;
   - `ui-shadcn/`, `ui-plain/`, `ai/`, `ci/`, `docker/`;
   - `feature/`: used only by `create feature`.

   It reads `it.*` from `templateContext` in `src/scaffold.ts`:
   - `it.name`, `it.framework`;
   - `it.isLight`, `it.isMedium`, `it.isHeavy`, `it.isTanStack`,
     `it.hasWebServer`;
   - `it.has.ci`, `.docker`, `.gitHooks`, `.ai`, `.e2e`, `.shadcn`;
   - `it.versions.node`, `.pnpm`, `.prettier`, `.prettierTailwindPlugin`,
     `.moarchWeb`;
   - `it.literal(text)`, the only way text from outside (the API
     description) enters code.

   Auto-escaping is off, and a misspelt variable fails the render. Write
   `<% if (it.isHeavy) { -%>` with `-%>`, so the tag leaves no blank line.

2. **Catalog entry** in `src/catalog.ts`:
   `entry(slug, path, template, { group, when, packages })`.
   - `slug` is unique: it is what `moarch-web update <slug>` takes.
   - `group` is the batch `update <group>` refreshes.
   - `when` is a named predicate (`light`, `webServer`,
     `withOption("docker")`, …). Leave it out for "always".
   - `packages` are the npm packages the file needs. Each needs a range in
     `src/package-versions.ts`: `dependency(...)` or `devDependency(...)`,
     with a reviewed `^major`.
   - Set `growsWithFeatures: true` only for a file that `create feature` adds
     lines to through a `// moarch:<anchor>`.
3. **Format.** Run `pnpm test formatting`. AC4 checks that every rendered
   file is already what Prettier, with the Tailwind class sorter, writes.
   When it fails, render the file, run Prettier on it, and copy the result
   back into the template.
4. **Test** in `tests/scaffold.test.ts`. Assert the content that matters,
   and that the file is absent where `when` says so.
5. If agents should know about the file, update `templates/ai/AGENTS.md.eta`
   and the generated skill that covers the task.

## A new checklist option

1. Add its id to `ChecklistOptionId` and an entry to `CHECKLIST` in
   `src/options.ts`. `ticked` is its default. `.moarch-web.yaml` records the
   id under `options`.
2. Add `has.<option>` to `templateContext` in `src/scaffold.ts`.
3. Add its files: catalog entries with `when: withOption("<id>")`, and
   `withoutOption` for any file it replaces, as `shadcn` and the plain UI kit
   do.
4. Add `<% if (it.has.<option>) { -%>` blocks to the shared templates:
   README, AGENTS.md, ci.yml, .gitignore.
5. Test it with the option on and off. `allChecklistCombinations()` picks the
   option up, so the fast suite renders and formats every combination on
   every framework.

## Done when

`pnpm check` passes. Then run `try-scaffold` on each framework that gets the
file.
