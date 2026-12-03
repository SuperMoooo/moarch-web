// The rules every moarch-web file follows, and the same ones it gives the
// projects it generates: strict types, no `any`, and a declared return type on
// every function (a callback typed by where it is passed is fine).
import javascript from "@eslint/js";
import prettierCompatible from "eslint-config-prettier";
import { defineConfig } from "eslint/config";
import typescript from "typescript-eslint";

export default defineConfig(
  {
    ignores: [
      "dist/",
      "node_modules/",
      "templates/",
      "upstream/",
      "coverage/",
      // Ultron's proof tests, parked under an initiative's `proofs/<area>/`
      // until a fix brief moves them back into `tests/`. They sit outside
      // `tsconfig.json`, so the type-aware rules cannot lint them there.
      "docs/shield/*/proofs/",
    ],
  },
  javascript.configs.recommended,
  typescript.configs.strictTypeChecked,
  typescript.configs.stylisticTypeChecked,
  {
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
    rules: {
      "@typescript-eslint/no-explicit-any": "error",
      "@typescript-eslint/explicit-function-return-type": [
        "error",
        { allowExpressions: false, allowTypedFunctionExpressions: true },
      ],
      "@typescript-eslint/restrict-template-expressions": ["error", { allowNumber: true }],
    },
  },
  prettierCompatible,
);
