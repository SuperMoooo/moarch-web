// The API client's retry policy (spec: "Retries"), run for real: the rendered
// `transport.ts` of a project is imported and driven with a fake network and
// fake timers. The project's own tests count attempts; this one also times
// them: a retry waits 300 ms, then 1 s, and a second 503 or a third failure
// ends the call.
//
// Only `api-error.ts` is stood in for (it needs `zod`, which this repo does not
// install): the transport needs just its `networkError` and `timeoutError`.
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { defaultChecklist } from "../src/options.ts";
import { planProject } from "../src/scaffold.ts";

interface Transport {
  sendApiRequest(request: Request, options?: { idempotent?: boolean }): Promise<Response>;
  RETRY_DELAYS_MS: readonly number[];
}

const API_ERROR_STAND_IN = `
export const networkError = (requestId) => Object.assign(new Error("network"), { code: "network_error", requestId });
export const timeoutError = (requestId) => Object.assign(new Error("timeout"), { code: "timeout", requestId });
`;

let transport: Transport;

beforeAll(async () => {
  const { plan } = planProject({ name: "shop", framework: "vite", checklist: defaultChecklist() });
  const source = plan.files.get("src/lib/api/transport.ts");
  if (source === undefined) {
    throw new Error("src/lib/api/transport.ts is not rendered");
  }
  const folder = mkdtempSync(join(tmpdir(), "moarch-web-transport-"));
  // Node loads the file as written, so the extensionless import needs its extension.
  writeFileSync(join(folder, "transport.ts"), source.replace('"./api-error"', '"./api-error.ts"'));
  writeFileSync(join(folder, "api-error.ts"), API_ERROR_STAND_IN);
  transport = (await import(pathToFileURL(join(folder, "transport.ts")).href)) as Transport;
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** A fetch that answers every attempt with [status], recording what each attempt sent. */
function stubFetch(status: number): { sent: Request[] } {
  const sent: Request[] = [];
  vi.stubGlobal("fetch", (request: Request) => {
    sent.push(request);
    return Promise.resolve(new Response("{}", { status }));
  });
  return { sent };
}

describe("the API client's retry timing", () => {
  it("retries a GET answered 503 after 300 ms, then after 1 s, and then gives the answer", async () => {
    vi.useFakeTimers();
    const { sent } = stubFetch(503);

    const call = transport.sendApiRequest(new Request("http://localhost/api/v1/ping"));
    let settled = false;
    void call.then(() => {
      settled = true;
    });

    await vi.advanceTimersByTimeAsync(299);
    expect(sent.length).toBe(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(sent.length).toBe(2);
    await vi.advanceTimersByTimeAsync(999);
    expect(sent.length).toBe(2);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(sent.length).toBe(3);

    const answer = await call;
    expect(answer.status).toBe(503);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(sent.length).toBe(3);
  });

  it("keeps one X-Request-ID and one Idempotency-Key over the retries of a write", async () => {
    vi.useFakeTimers();
    const { sent } = stubFetch(502);

    const call = transport.sendApiRequest(
      new Request("http://localhost/api/v1/orders", { method: "POST", body: "{}" }),
    );
    await vi.advanceTimersByTimeAsync(1_300);
    await call;

    expect(sent.length).toBe(3);
    expect(new Set(sent.map((request) => request.headers.get("X-Request-ID"))).size).toBe(1);
    expect(new Set(sent.map((request) => request.headers.get("Idempotency-Key"))).size).toBe(1);
    expect(sent[0]?.headers.get("Idempotency-Key")).toMatch(/^[0-9a-f]{32}$/);
  });

  it("never retries a write sent without an idempotency key", async () => {
    vi.useFakeTimers();
    const { sent } = stubFetch(503);

    const call = transport.sendApiRequest(
      new Request("http://localhost/api/v1/orders", { method: "POST", body: "{}" }),
      { idempotent: false },
    );
    await vi.advanceTimersByTimeAsync(5_000);
    const answer = await call;

    expect(answer.status).toBe(503);
    expect(sent.length).toBe(1);
    expect(sent[0]?.headers.has("Idempotency-Key")).toBe(false);
  });

  it("does not retry a 500", async () => {
    vi.useFakeTimers();
    const { sent } = stubFetch(500);

    const call = transport.sendApiRequest(new Request("http://localhost/api/v1/ping"));
    await vi.advanceTimersByTimeAsync(5_000);
    await call;

    expect(sent.length).toBe(1);
  });

  it("names its waits 300 ms and 1 s", () => {
    expect(transport.RETRY_DELAYS_MS).toEqual([300, 1_000]);
  });
});
