// What `init` asks: the framework, and which checklist options to generate.

/** What a project is built on; chosen once at `init` and never changed (ADR 0002). */
export type Framework = "vite" | "start" | "next";

/** One framework as the wizard offers it. */
export interface FrameworkChoice {
  readonly id: Framework;
  readonly size: "Light" | "Medium" | "Heavy";
  readonly label: string;
  readonly hint: string;
  /** Whether it has a web server, which renders pages and forwards calls. */
  readonly hasWebServer: boolean;
}

/** The three frameworks, light to heavy, in the order the wizard lists them. */
export const FRAMEWORKS: readonly FrameworkChoice[] = [
  {
    id: "vite",
    size: "Light",
    label: "Vite + TanStack Router",
    hint: "A single-page app, for apps behind a login.",
    hasWebServer: false,
  },
  {
    id: "start",
    size: "Medium",
    label: "TanStack Start",
    hint: "Server-rendered, for public pages that need SEO.",
    hasWebServer: true,
  },
  {
    id: "next",
    size: "Heavy",
    label: "Next.js",
    hint: "For large public products.",
    hasWebServer: true,
  },
];

/** Whether [value] names a framework (`vite`, `start` or `next`). */
export function isFramework(value: string): value is Framework {
  return FRAMEWORKS.some((framework) => framework.id === value);
}

/** [value] as a framework, or undefined when it names none. */
export function parseFramework(value: string): Framework | undefined {
  return isFramework(value) ? value : undefined;
}

/** The framework's wizard entry. */
export function frameworkChoice(framework: Framework): FrameworkChoice {
  const choice = FRAMEWORKS.find((candidate) => candidate.id === framework);
  if (choice === undefined) {
    throw new Error(`Unknown framework ${framework}`);
  }
  return choice;
}

/** One thing `init` can generate, ticked or not. */
export type ChecklistOptionId = "ci" | "docker" | "git-hooks" | "ai" | "e2e" | "shadcn";

/** A checklist option as the wizard shows it. */
export interface ChecklistOption {
  readonly id: ChecklistOptionId;
  readonly label: string;
  /** Whether it starts ticked. Every option does in 0.1.0. */
  readonly ticked: boolean;
}

/** "What to generate", in the wizard's order. */
export const CHECKLIST: readonly ChecklistOption[] = [
  { id: "ci", label: "GitHub Actions CI", ticked: true },
  { id: "docker", label: "Dockerfile", ticked: true },
  { id: "git-hooks", label: "Git hooks (lefthook)", ticked: true },
  { id: "ai", label: "AI agent guide", ticked: true },
  { id: "e2e", label: "End-to-end tests (Playwright)", ticked: true },
  { id: "shadcn", label: "shadcn/ui", ticked: true },
];

/** Whether [value] names a checklist option. */
export function isChecklistOptionId(value: string): value is ChecklistOptionId {
  return CHECKLIST.some((option) => option.id === value);
}

/** The options ticked to begin with, which `--all` and a run with no terminal take. */
export function defaultChecklist(): ReadonlySet<ChecklistOptionId> {
  return new Set(CHECKLIST.filter((option) => option.ticked).map((option) => option.id));
}

/** Every answer `init` collects; everything a template can depend on. */
export interface ProjectOptions {
  readonly name: string;
  readonly framework: Framework;
  readonly checklist: ReadonlySet<ChecklistOptionId>;
}

/** Whether [options] has the checklist option [id] ticked. */
export function hasOption(options: ProjectOptions, id: ChecklistOptionId): boolean {
  return options.checklist.has(id);
}

/** Every subset of the checklist: 2^6 combinations, for tests that render them all. */
export function allChecklistCombinations(): ReadonlySet<ChecklistOptionId>[] {
  const ids = CHECKLIST.map((option) => option.id);
  const combinations: ReadonlySet<ChecklistOptionId>[] = [];
  for (let mask = 0; mask < 2 ** ids.length; mask += 1) {
    combinations.push(new Set(ids.filter((_, index) => (mask & (1 << index)) !== 0)));
  }
  return combinations;
}
