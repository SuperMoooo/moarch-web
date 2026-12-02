import { defineConfig } from "tsdown";

// One executable bundle: `dist/cli.mjs`, the `moarch-web` bin. The templates
// ship beside it in `templates/` and are read at run time.
export default defineConfig({
  entry: { cli: "src/main.ts" },
  format: "esm",
  platform: "node",
  target: "node24",
  dts: false,
});
