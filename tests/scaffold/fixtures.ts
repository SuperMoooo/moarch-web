// Files the scaffold suite adds to a generated project to drive AC23 and AC24
// in a real browser: a second route, linked from the navigation, whose code
// loads when the link is followed; a route whose API call fails; and the
// Playwright spec for both. They are fixtures,
// not part of what `init` generates.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

import type { Framework } from "../../src/options.ts";

// Not exported: TanStack's router plugin moves a route's component into its
// own code file only when nothing else can import it.
const SECOND_PAGE = `function SecondPage(): ReactElement {
  return <h1 className="text-2xl font-semibold">Second page</h1>;
}`;

// The API is unreachable in the e2e run, so the forwarder answers 502 with a
// request ID: the error page must show it as the reference, and no detail.
const BROKEN_PAGE = `function BrokenPage(): ReactElement {
  useQuery({
    queryKey: ["broken"],
    queryFn: () => callApi({ path: "/api/v1/broken", idempotent: false }, z.unknown()),
    throwOnError: true,
  });
  return <h1>Not reached</h1>;
}`;

function tanstackFiles(): Record<string, string> {
  return {
    "src/routes/second.tsx": `import { createFileRoute } from "@tanstack/react-router";
import type { ReactElement } from "react";

${SECOND_PAGE}

export const Route = createFileRoute("/second")({ component: SecondPage });
`,
    "src/routes/broken.tsx": `import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import type { ReactElement } from "react";
import { z } from "zod";

import { callApi } from "@/lib/api/client";

${BROKEN_PAGE}

export const Route = createFileRoute("/broken")({ component: BrokenPage });
`,
  };
}

function nextFiles(): Record<string, string> {
  return {
    "src/app/second/page.tsx": `"use client";

import type { ReactElement } from "react";

${SECOND_PAGE.replace("function SecondPage", "export default function SecondPage")}
`,
    "src/app/broken/page.tsx": `"use client";

import { useQuery } from "@tanstack/react-query";
import type { ReactElement } from "react";
import { z } from "zod";

import { callApi } from "@/lib/api/client";

${BROKEN_PAGE.replace("function BrokenPage", "export default function BrokenPage")}
`,
  };
}

// After the reload, TanStack Router is already on the second page and asks
// for its code again by itself. Next.js reloads the page the link was
// followed from, so the person follows it again.
const FOLLOW_AGAIN: Record<Framework, string> = {
  vite: "",
  start: "",
  next: "  await followSecondPageLink(page);\n",
};

const spec = (
  framework: Framework,
): string => `import { expect, test, type Page } from "@playwright/test";

const SCRIPT = /\\.js(\\?.*)?$/;

/**
 * Opens the home page with every script it loads allowed, and every later
 * one (the next route's code) aborted. Next.js prefetches a linked route's
 * code while the page is idle, so its prefetches are refused too: the code
 * must be asked for when the link is followed.
 */
async function openHomeThenAbortNewScripts(page: Page): Promise<void> {
  const loaded = new Set<string>();
  page.on("request", (request) => {
    if (SCRIPT.test(request.url())) {
      loaded.add(request.url());
    }
  });
  await page.route("**/*", (route) =>
    route.request().headers()["next-router-prefetch"] === undefined ? route.fallback() : route.abort(),
  );
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  const homeScripts = new Set(loaded);
  await page.route(SCRIPT, (route) => (homeScripts.has(route.request().url()) ? route.fallback() : route.abort()));
}

/** Counts the page's full loads from now on. */
function countLoads(page: Page): { loads: number } {
  const counter = { loads: 0 };
  page.on("load", () => {
    counter.loads += 1;
  });
  return counter;
}

async function followSecondPageLink(page: Page): Promise<void> {
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Second page" }).click();
}

test("a route whose code fails to load reloads once, then shows the error page (AC23)", async ({ page }) => {
  await openHomeThenAbortNewScripts(page);
  const counter = countLoads(page);

  await followSecondPageLink(page);
  await expect.poll(() => counter.loads, { timeout: 15_000 }).toBe(1);
${FOLLOW_AGAIN[framework]}
  await expect(page.getByRole("heading", { name: "Something went wrong" })).toBeVisible({ timeout: 15_000 });
  expect(counter.loads).toBe(1);
});

test("a failed API call shows the error page with its reference and no detail (AC24)", async ({ page }) => {
  await page.goto("/broken");

  await expect(page.getByRole("heading", { name: "Something went wrong" })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(/^Reference:/)).toBeVisible();
  await expect(page.getByText(/api_unreachable|could not be reached|\\bat \\w+ \\(/)).toHaveCount(0);
});
`;

const NAV_ANCHOR = "// moarch:nav";

/** Adds the second page to the navigation, the way `create feature` adds a link. */
function addSecondPageLink(root: string): void {
  const navLinksPath = join(root, "src/components/layout/nav-links.ts");
  const navLinks = readFileSync(navLinksPath, "utf8");
  const anchorLine = navLinks.split("\n").find((line) => line.trim() === NAV_ANCHOR);
  if (anchorLine === undefined) {
    throw new Error(`${navLinksPath} has no ${NAV_ANCHOR} line.`);
  }
  const indentation = anchorLine.slice(0, anchorLine.indexOf(NAV_ANCHOR));
  const link = `${indentation}{ to: "/second", label: "Second page" },\n`;
  writeFileSync(navLinksPath, navLinks.replace(anchorLine, `${link}${anchorLine}`));
}

/** Writes the AC23/AC24 fixtures into the project at [root]. */
export function addBrowserFixtures(root: string, framework: Framework): void {
  const files = {
    ...(framework === "next" ? nextFiles() : tanstackFiles()),
    "e2e/fixtures.spec.ts": spec(framework),
  };
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), content);
  }
  addSecondPageLink(root);
}
