# moarch-web

A CLI that scaffolds and grows React web apps on Tailwind and TypeScript. These
are the words it uses where a term needs pinning down; where a word also
appears in its siblings, moarch (Flutter) and moarch-py (FastAPI), it means
the same thing there.

## Project shape

**Framework**:
What a generated project is built on, chosen once at `init` by how big the app
is: light (Vite), medium (TanStack Start) or heavy (Next.js). Every generated
file follows it, and a project never changes it.
_Avoid_: Tier, preset, stack, template, weight

**Preset**:
A kind of app `init` can start from; it only pre-ticks and locks checklist
options and is never recorded in the project.
_Avoid_: Template, project type, profile, framework

**Feature**:
One business area of a generated project, with its own screens, data calls and
checks; features never import one another.
_Avoid_: Module (moarch-py's word), domain, page, section

**Checklist option**:
One thing `init` can generate, ticked or not, that a project either has or does not.
_Avoid_: Flag, feature toggle, add-on

**Anchor**:
A `// moarch:<name>` comment in a generated file, marking where moarch-web adds
lines later; the owner keeps it when editing around it.
_Avoid_: Marker, hook, placeholder

## Talking to the API

**API**:
The separate backend a generated project talks to, a moarch-py project or any
API that publishes an OpenAPI description; it owns the data and the business rules.
_Avoid_: Backend, server, BFF

**API description**:
The OpenAPI document an API publishes about its endpoints, from which a
project's client is generated.
_Avoid_: Spec (the feature factory's word for a plan), schema, swagger

**Web server**:
The part of a medium or heavy project that renders pages and forwards calls to
the API; it owns no data. A light project has none.
_Avoid_: Backend, API, Node server

**Request ID**:
The ID one call to the API carries, the same across its retries, that ties the
error a user sees to every line the API logged for it.
_Avoid_: Correlation ID, trace ID

**Idempotency key**:
A value the app chooses for one write and sends again on every retry of it, so
the API does the work only once.
_Avoid_: Request ID, dedupe key

## Keeping a project current

**Refresh**:
Rewriting an untouched generated file from the current templates.
_Avoid_: Regenerate, sync, upgrade

**Edited file**:
A generated file whose content no longer matches what moarch-web last wrote.
_Avoid_: Modified, dirty, changed file

**Needs review**:
An edited file whose template has also changed since moarch-web last wrote it;
it is shown, never overwritten unless the owner forces it.
_Avoid_: Conflict
