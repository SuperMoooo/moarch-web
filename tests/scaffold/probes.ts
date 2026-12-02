// HTTP probes for a running app: requests sent byte for byte as written, and
// the security headers every response must carry (AC19).
import { request as httpRequest, type IncomingHttpHeaders } from "node:http";

import { expect } from "vitest";

/** What came back from a probe. */
export interface ProbeAnswer {
  readonly status: number;
  readonly headers: IncomingHttpHeaders;
  readonly body: string;
}

/** A request to send exactly as written. */
export interface Probe {
  readonly method?: string;
  /** Sent as is: `fetch` would resolve `/api/../x` to `/x` before sending it. */
  readonly path: string;
  readonly headers?: Readonly<Record<string, string>>;
  readonly body?: Buffer;
  /** Sends [body] in chunks with no Content-Length, so its size is unknown up front. */
  readonly chunked?: boolean;
}

/** Sends [probe] to the server at [baseUrl] and collects the whole answer. */
export function send(baseUrl: string, probe: Probe): Promise<ProbeAnswer> {
  const { hostname, port } = new URL(baseUrl);
  return new Promise((resolve, reject) => {
    const request = httpRequest({
      host: hostname,
      port,
      method: probe.method ?? "GET",
      path: probe.path,
      headers: probe.headers,
      // A connection of its own: a server may close one after refusing a
      // large body, and a reused one would fail the next probe.
      agent: false,
    });
    let answered = false;
    request.on("response", (response) => {
      answered = true;
      const chunks: Buffer[] = [];
      response.on("data", (chunk: Buffer) => chunks.push(chunk));
      response.on("end", () => {
        resolve({
          status: response.statusCode ?? 0,
          headers: response.headers,
          body: Buffer.concat(chunks).toString("utf8"),
        });
      });
    });
    // A server that refuses a large body answers early and closes the
    // connection while the body is still being sent; the answer is what counts.
    request.on("error", (error) => {
      if (!answered) {
        reject(error);
      }
    });
    if (probe.body === undefined) {
      request.end();
    } else if (probe.chunked === true) {
      writeInChunks(request, probe.body);
    } else {
      request.setHeader("Content-Length", probe.body.byteLength);
      request.end(probe.body);
    }
  });
}

function writeInChunks(request: ReturnType<typeof httpRequest>, body: Buffer): void {
  const chunkSize = 64 * 1024;
  for (let offset = 0; offset < body.byteLength; offset += chunkSize) {
    request.write(body.subarray(offset, offset + chunkSize));
  }
  request.end();
}

/** The `error.code` of an answer in moarch-py's error shape. */
export function errorCode(answer: ProbeAnswer): string {
  const body = JSON.parse(answer.body) as { error?: { code?: unknown; message?: unknown } };
  expect(typeof body.error?.message).toBe("string");
  return String(body.error?.code);
}

function header(answer: ProbeAnswer, name: string): string {
  const value = answer.headers[name];
  return Array.isArray(value) ? value.join(", ") : (value ?? "");
}

/** The CSP's directives by name, each with its sources. */
function cspDirectives(policy: string): Map<string, string[]> {
  return new Map(
    policy
      .split(";")
      .map((directive) => directive.trim().split(/\s+/))
      .filter(([name]) => name !== undefined && name !== "")
      .map(([name = "", ...sources]) => [name, sources]),
  );
}

/**
 * Which scripts the policy allows: a page on medium and heavy names its
 * nonce, light names only `'self'`, and a file or forwarded answer, which runs
 * no script, may carry either.
 */
export type ScriptPolicy = "nonce" | "self" | "nonce or self";

/**
 * Checks the headers the spec puts on every response (AC19), and returns the
 * script nonce when the policy has one.
 */
export function expectSecurityHeaders(
  answer: ProbeAnswer,
  scripts: ScriptPolicy,
): string | undefined {
  const directives = cspDirectives(header(answer, "content-security-policy"));
  expect(directives.get("default-src")).toEqual(["'self'"]);
  expect(directives.get("style-src")).toEqual(["'self'", "'unsafe-inline'"]);
  expect(directives.get("img-src")).toEqual(["'self'", "data:", "blob:"]);
  expect(directives.get("font-src")).toEqual(["'self'"]);
  expect(directives.get("connect-src")).toEqual(["'self'"]);
  expect(directives.get("object-src")).toEqual(["'none'"]);
  expect(directives.get("base-uri")).toEqual(["'self'"]);
  expect(directives.get("form-action")).toEqual(["'self'"]);
  expect(directives.get("frame-ancestors")).toEqual(["'none'"]);
  expect(directives.has("upgrade-insecure-requests")).toBe(true);

  const scriptSources = directives.get("script-src") ?? [];
  expect(scriptSources).not.toContain("'unsafe-inline'");
  expect(scriptSources).not.toContain("'unsafe-eval'");
  const nonce = scriptSources.find((source) => source.startsWith("'nonce-"));
  const hasNonce = scripts === "nonce" || (scripts === "nonce or self" && nonce !== undefined);
  expect(scriptSources).toEqual(hasNonce ? ["'self'", nonce, "'strict-dynamic'"] : ["'self'"]);

  expect(header(answer, "strict-transport-security")).toBe("max-age=63072000; includeSubDomains");
  expect(header(answer, "x-content-type-options")).toBe("nosniff");
  expect(header(answer, "referrer-policy")).toBe("strict-origin-when-cross-origin");
  expect(header(answer, "permissions-policy")).toBe("camera=(), microphone=(), geolocation=()");
  expect(header(answer, "x-frame-options")).toBe("DENY");
  return nonce;
}

/** The first built script the page at [answer] loads: `/assets/…` or `/_next/static/…`. */
export function firstScriptPath(answer: ProbeAnswer): string {
  const match = /\/(?:assets|_next\/static)\/[^"'?\s]+\.js/.exec(answer.body);
  if (match === null) {
    throw new Error(`The page loads no built script:\n${answer.body.slice(0, 500)}`);
  }
  return match[0];
}

/** True when [forwardedFor] ends with this machine's loopback address. */
export function endsWithLoopback(forwardedFor: string): boolean {
  const last = forwardedFor.split(",").at(-1)?.trim() ?? "";
  return ["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(last);
}
