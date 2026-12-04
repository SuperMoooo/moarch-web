# Changelog

## 0.1.2 — 04/12/2026

- Every pull request and release tag now packs the npm package, checks its
  file list and runs it on Ubuntu and Windows before anything is published.
- Generated projects carry almost no comments. Comments that repeated the
  code or explained a design are gone; what is left is one line each, for a
  platform or library quirk, a workaround, or an anchor. Every exported
  function and component keeps a one-line doc comment. Nothing a generated
  project does has changed: run `moarch-web update` to refresh the files you
  have not edited.
- The generated `AGENTS.md` and `make-readable` skill teach the same rule:
  delete a comment that restates the code, turn one that explains it into a
  name, move a design note to `docs/`, and keep only the one-line facts.

## 0.1.0 — not published

- First release: `init` for the light (Vite + TanStack Router), medium
  (TanStack Start) and heavy (Next.js) frameworks, `create feature`, `update`
  and `doctor [--fix]`.
