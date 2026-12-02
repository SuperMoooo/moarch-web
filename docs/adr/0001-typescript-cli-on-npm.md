# The CLI is TypeScript on Node, published to npm

moarch-web is written in TypeScript and published to npm (`pnpm dlx moarch-web init`),
like create-vite, create-next-app and create-t3-app, rather than in Python
reusing moarch-py's engine or in Dart reusing moarch's. Anyone building a web
app already has Node; a Python or Dart CLI would make every user install uv or
the Dart SDK only to scaffold a React app. The engine's design is ported from
moarch-py (a pure plan of files, checked for conflicts before the first write,
a catalog of every generated file, anchors, a manifest of hashes), but the code
is new, so the two must be kept in step by hand.
