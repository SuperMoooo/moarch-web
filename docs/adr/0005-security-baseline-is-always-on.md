# The security baseline is always on, not a checklist

moarch-py offers its security pieces as opt-in checklist options. moarch-web
gives every project its baseline instead, with no box to untick: security
headers and a nonce-based CSP, auth checked again inside every server function
and handler (middleware does not protect them), an Origin check on writes,
validation at every boundary, a typed config that keeps server-only values out
of the browser, error boundaries that show a request ID instead of a stack
trace, and pnpm's supply-chain defaults. These cost nothing at runtime, and a
web app is exposed to every browser from its first deploy. Rate limiting and
lockout stay the API's job.
