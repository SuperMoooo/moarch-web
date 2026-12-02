# The framework is chosen once and recorded; it is not a preset

The siblings' presets only pre-tick checklist options and are never recorded
(moarch-py ADR 0003). The framework is different: light (Vite), medium
(TanStack Start) and heavy (Next.js) write different route, data-loading and
rendering files, so every later command must know which one a project uses.
So the framework is its own `init` question (`--framework vite|start|next`),
recorded in `.moarch-web.yaml` and checked against `package.json` by `doctor`,
and `--preset` keeps the siblings' meaning, a kind of app.

## Consequences

A project never moves to another framework through moarch-web; the docs
describe a fresh `init` and moving the features across by hand.
