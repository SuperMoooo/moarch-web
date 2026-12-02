/** Where a command writes what it has to say, so tests can read it back. */
export interface Output {
  /** A line of normal output, to stdout. */
  line(text: string): void;
  /** A warning or an error, to stderr. */
  problem(text: string): void;
}

/** The real terminal. */
export const processOutput: Output = {
  line(text: string): void {
    process.stdout.write(`${text}\n`);
  },
  problem(text: string): void {
    process.stderr.write(`${text}\n`);
  },
};

/** An output that keeps every line, in order, for tests and `runCli`. */
export class RecordedOutput implements Output {
  readonly lines: string[] = [];

  line(text: string): void {
    this.lines.push(text);
  }

  problem(text: string): void {
    this.lines.push(text);
  }

  /** Everything written, one line per entry. */
  get text(): string {
    return this.lines.join("\n");
  }
}

/**
 * [text] safe to print, with every control character as `?`. Text from an
 * API description or a cloned repository's manifest could otherwise hide
 * terminal escape codes (an OSC 52 clipboard write, a CSI screen clear).
 */
export function printable(text: string): string {
  return Array.from(text, (character) => {
    const code = character.codePointAt(0) ?? 0;
    const isControl = code < 0x20 || (code >= 0x7f && code <= 0x9f);
    return isControl ? "?" : character;
  }).join("");
}
