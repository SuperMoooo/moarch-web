// The interactive questions `init` asks a person at a terminal, through
// @clack/prompts. Without a terminal (CI, a pipe, an agent), commands never
// ask: they take the defaults or stop with a message naming the flag.
import { isCancel, multiselect, select } from "@clack/prompts";

import { CHECKLIST, FRAMEWORKS, type ChecklistOptionId, type Framework } from "./options.ts";

/** The questions a command can ask, or a terminal with no one to answer them. */
export interface Terminal {
  /** Whether a person can answer questions. */
  readonly isInteractive: boolean;
  /** "How big is the app?"; undefined when the person cancels. */
  chooseFramework(): Promise<Framework | undefined>;
  /** "What to generate", starting from [ticked]; undefined when the person cancels. */
  chooseOptions(
    ticked: ReadonlySet<ChecklistOptionId>,
  ): Promise<ReadonlySet<ChecklistOptionId> | undefined>;
}

/** The real terminal: interactive when both stdin and stdout are one. */
export const promptTerminal: Terminal = {
  isInteractive: process.stdin.isTTY && process.stdout.isTTY,

  async chooseFramework(): Promise<Framework | undefined> {
    const answer = await select<Framework>({
      message: "How big is the app?",
      options: FRAMEWORKS.map((framework) => ({
        value: framework.id,
        label: `${framework.size}: ${framework.label}`,
        hint: framework.hint,
      })),
    });
    return isCancel(answer) ? undefined : answer;
  },

  async chooseOptions(
    ticked: ReadonlySet<ChecklistOptionId>,
  ): Promise<ReadonlySet<ChecklistOptionId> | undefined> {
    const answer = await multiselect<ChecklistOptionId>({
      message: "What to generate",
      options: CHECKLIST.map((option) => ({ value: option.id, label: option.label })),
      initialValues: [...ticked],
      required: false,
    });
    return isCancel(answer) ? undefined : new Set(answer);
  },
};
