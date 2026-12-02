# The data and business rules live in a separate API

A generated web project never has its own database or business logic, even on
TanStack Start or Next.js, which could host both: on those frameworks the web
server only renders pages and forwards calls. The API is a moarch-py project,
or any API that publishes an OpenAPI description, and the project's client is
generated from that description, speaking moarch-py's contract (its error
shape, `X-Request-ID`, `Idempotency-Key`). This keeps one backend for the web
and the Flutter apps alike, and keeps the web project a client however big it
grows.
