import { defineConfig } from "vitest/config";

// Two suites. `fast` needs no network and runs on every push; `scaffold`
// generates real projects, installs them and runs their commands, so it runs
// in CI only (`pnpm test:scaffold`).
//
// Ultron's proofs carry the `security` tag, so they run on their own with
// `vitest run --tags-filter security`.
const TAGS = [
  { name: "security", description: "Ultron's attack proofs, kept as regression tests" },
];
export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: "fast",
          include: ["tests/**/*.test.ts"],
          exclude: ["tests/scaffold/**"],
          tags: TAGS,
        },
      },
      {
        test: {
          name: "scaffold",
          include: ["tests/scaffold/**/*.test.ts"],
          testTimeout: 1_200_000,
          hookTimeout: 1_200_000,
          fileParallelism: false,
          tags: TAGS,
        },
      },
    ],
  },
});
