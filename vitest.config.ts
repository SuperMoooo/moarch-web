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

// Fast-suite tests that start real processes (pnpm, node, a project's own
// Prettier) take about a second on an idle machine but went past Vitest's
// 5000 ms default on a busy one (EDITH's F4), and CI's Windows runner is
// slower still. 30 s leaves room for that; the slowest such test on Windows CI
// should stay under a third of it.
const FAST_TIMEOUT_MS = 30_000;

// On GitHub Actions, list every test with its duration, so the margin under
// FAST_TIMEOUT_MS can be read from the check job's log. `github-actions` keeps
// the annotations CI gets by default. Locally, Vitest's own default stays.
const onGitHubActions = process.env["GITHUB_ACTIONS"] === "true";

export default defineConfig({
  test: {
    ...(onGitHubActions ? { reporters: ["verbose", "github-actions"] } : {}),
    projects: [
      {
        test: {
          name: "fast",
          include: ["tests/**/*.test.ts"],
          exclude: ["tests/scaffold/**"],
          testTimeout: FAST_TIMEOUT_MS,
          hookTimeout: FAST_TIMEOUT_MS,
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
