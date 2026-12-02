# Every file comes from moarch-web's own templates

Flutter moarch runs on top of `flutter create`, because that writes thousands
of lines of native project files nobody wants to template. A web starter is a
dozen small files, nearly all of which moarch-web would replace, and the
official initializers (create-vite, `tanstack create`, create-next-app) change
their output between minor releases; create-next-app began writing its own
`AGENTS.md` in 16.2. So `init` never calls them: the same moarch-web version
always writes the same project, `--dry-run` is exact, tests render every
combination offline, and `update` knows what it wrote. shadcn/ui components
are copied into the templates from a pinned version for the same reason.

## Consequences

Upstream changes are ours to follow: a weekly CI job runs the official
initializers and shadcn, compares their output with a stored snapshot of
upstream (`upstream/`), and opens an issue when upstream has moved. It never
compares upstream with the templates, so moarch-web's own adjustments are
never reported as a difference.
