# The browser reaches the API only through the app's own `/api`

Browser code never calls the API's address. A light app's `/api` is forwarded
by the Vite dev server and, in production, by the nginx in its Docker image; a
medium or heavy app's `/api/*` is forwarded by its web server, whose
server-side code calls `API_URL` directly. So no project needs CORS, one build
moves from staging to production by changing `API_URL` alone, and sign-in can
later keep its tokens on the web server behind an HttpOnly cookie (the
backend-for-frontend pattern of RFC 10017) instead of in browser JavaScript.

## Consequences

Every call takes one more hop, and a light app needs a host that can forward
`/api`: static-only hosts such as GitHub Pages cannot serve one.
