// A line diff for `update --diff`: what a refresh would change, as `-` and `+`
// lines with a little context, like `git diff` without the headers.

/** One line of a diff. */
interface DiffLine {
  readonly kind: " " | "-" | "+";
  readonly text: string;
}

// The table of common-subsequence lengths is (lines × lines); generated files
// are small, so the simple quadratic method is plenty.
function diffLines(before: readonly string[], after: readonly string[]): DiffLine[] {
  const common: number[][] = Array.from({ length: before.length + 1 }, () =>
    new Array<number>(after.length + 1).fill(0),
  );
  for (let i = before.length - 1; i >= 0; i -= 1) {
    for (let j = after.length - 1; j >= 0; j -= 1) {
      const row = common[i] ?? [];
      row[j] =
        before[i] === after[j]
          ? (common[i + 1]?.[j + 1] ?? 0) + 1
          : Math.max(common[i + 1]?.[j] ?? 0, row[j + 1] ?? 0);
    }
  }
  const lines: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < before.length || j < after.length) {
    if (i < before.length && j < after.length && before[i] === after[j]) {
      lines.push({ kind: " ", text: before[i] ?? "" });
      i += 1;
      j += 1;
    } else if (
      j < after.length &&
      (i >= before.length || (common[i]?.[j + 1] ?? 0) >= (common[i + 1]?.[j] ?? 0))
    ) {
      lines.push({ kind: "+", text: after[j] ?? "" });
      j += 1;
    } else {
      lines.push({ kind: "-", text: before[i] ?? "" });
      i += 1;
    }
  }
  return lines;
}

const CONTEXT_LINES = 3;

/**
 * The changes from [before] to [after], each with up to three unchanged lines
 * around it; an empty array when they are the same.
 */
export function textDiff(before: string, after: string): string[] {
  const lines = diffLines(
    before.replaceAll("\r\n", "\n").split("\n"),
    after.replaceAll("\r\n", "\n").split("\n"),
  );
  const isNearChange = lines.map((_, index) =>
    lines
      .slice(Math.max(0, index - CONTEXT_LINES), index + CONTEXT_LINES + 1)
      .some((line) => line.kind !== " "),
  );
  const output: string[] = [];
  let wasShown = true;
  lines.forEach((line, index) => {
    if (!isNearChange[index]) {
      wasShown = false;
      return;
    }
    if (!wasShown && output.length > 0) {
      output.push("…");
    }
    output.push(`${line.kind} ${line.text}`);
    wasShown = true;
  });
  return lines.some((line) => line.kind !== " ") ? output : [];
}
