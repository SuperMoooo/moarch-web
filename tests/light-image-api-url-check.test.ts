// Light's container checks API_URL and API_TIMEOUT_MS before nginx renders its
// configuration (docker-entrypoint.d/10-check-api-url.envsh): it refuses a
// missing or malformed API_URL, naming it, refuses nginx directives hidden in
// it, and exports API_TIMEOUT_MS's default of 30000.
//
// The nginx image sources a `.envsh` file only when it is executable, and
// otherwise logs "Ignoring …, not executable" and starts without it. moarch-web
// writes the file with the default mode (0644 on Linux and macOS), and git
// records it as 100644 from any checkout, so an image built on Linux, as CI
// builds it, would skip every one of those checks. Only Docker Desktop on
// Windows hands the build every file as executable, which hides the problem.
// So the image itself must make the check executable.
import { describe, expect, it } from "vitest";

import { defaultChecklist } from "../src/options.ts";
import { renderCatalog } from "../src/scaffold.ts";

const CHECK_FILE = "10-check-api-url.envsh";

/** The light project's Dockerfile, as `init --framework vite --all` writes it. */
function lightDockerfile(): string {
  const files = renderCatalog({ name: "shop", framework: "vite", checklist: defaultChecklist() });
  const dockerfile = files.find((file) => file.path === "Dockerfile");
  if (dockerfile === undefined) {
    throw new Error("The light project has no Dockerfile.");
  }
  return dockerfile.content;
}

/** Whether a `chmod` mode, octal (`0755`) or symbolic (`+x`, `a+rx`), lets the file be executed. */
function isExecutableMode(mode: string): boolean {
  if (/^[0-7]{3,4}$/.test(mode)) {
    // An odd digit in owner, group or other carries the execute bit.
    return /[1357]/.test(mode.slice(-3));
  }
  return /^[ugoa]*[+=][rwX]*x/.test(mode);
}

/** Whether [line] of a Dockerfile leaves the check file executable in the image. */
function makesCheckExecutable(line: string): boolean {
  if (!line.includes(CHECK_FILE)) {
    return false;
  }
  const copyMode = /^COPY\s+.*--chmod=(\S+)/.exec(line)?.[1];
  if (copyMode !== undefined) {
    return isExecutableMode(copyMode);
  }
  const chmodMode = /^RUN\s+.*\bchmod\s+(\S+)/.exec(line)?.[1];
  return chmodMode !== undefined && isExecutableMode(chmodMode);
}

describe("the light image's API_URL check", { tags: ["security"] }, () => {
  it("runs in an image built from a Linux checkout, where the check file is not executable", () => {
    const lines = lightDockerfile().split("\n");

    expect(
      lines.some(makesCheckExecutable),
      `No line of the Dockerfile makes ${CHECK_FILE} executable:\n${lines.filter((line) => line.includes(CHECK_FILE)).join("\n")}`,
    ).toBe(true);
  });
});
