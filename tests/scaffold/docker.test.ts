// AC18 and light's part of AC19: the light Docker image (nginx) forwards like
// the medium and heavy servers, sets the security headers on every response,
// and refuses to start without API_URL.
//
// It runs on Linux only: GitHub's Windows runners run Windows containers, and
// the image is a Linux one. The container shares the host's network, so the
// stub API on 127.0.0.1 is the container's 127.0.0.1 too.
import { join } from "node:path";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  endsWithLoopback,
  errorCode,
  expectSecurityHeaders,
  firstScriptPath,
  send,
} from "./probes.ts";
import { FRAMEWORK, StubApi, moarchWeb, mustRun, run, runWithout, workspace } from "./support.ts";

const IMAGE = "moarch-web-scaffold-light";
const CONTAINER = "moarch-web-scaffold-light";
const APP_URL = "http://localhost:8080";

/** Waits until the container's nginx answers, or a minute passes. */
async function waitForContainer(): Promise<void> {
  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline) {
    try {
      await fetch(APP_URL, { signal: AbortSignal.timeout(2_000) });
      return;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
  }
  throw new Error(`The container did not answer at ${APP_URL} within a minute.`);
}

describe.runIf(FRAMEWORK === "vite" && process.platform === "linux")(
  "the light Docker image",
  () => {
    const stub = new StubApi();
    let root = "";

    beforeAll(async () => {
      const parent = workspace();
      const init = await moarchWeb(parent, ["init", "shop", "--framework", "vite", "--all"]);
      expect(init.exitCode, init.output).toBe(0);
      root = join(parent, "shop");
      await mustRun(root, "docker", ["build", "--tag", IMAGE, "."]);
      const apiUrl = await stub.start();
      await mustRun(root, "docker", [
        ...["run", "--detach", "--rm", "--network", "host", "--name", CONTAINER],
        ...["--env", `API_URL=${apiUrl}`, "--env", "API_TIMEOUT_MS=1000", IMAGE],
      ]);
      await waitForContainer();
    });

    afterAll(async () => {
      await run(root, "docker", ["stop", CONTAINER]);
      await stub.stop();
    });

    function receivedSince(count: number): string[] {
      return stub.received.slice(count).map((request) => request.url);
    }

    it("puts the security headers on every kind of response (AC19)", async () => {
      const home = await send(APP_URL, { path: "/" });
      const missingAsset = await send(APP_URL, { path: "/assets/x.js" });
      const script = await send(APP_URL, { path: firstScriptPath(home) });
      const forwarded = await send(APP_URL, { path: "/api/v1/ping" });
      const badPath = await send(APP_URL, { path: "/api/../x" });

      expect([home.status, missingAsset.status, script.status, forwarded.status]).toEqual([
        200, 404, 200, 200,
      ]);
      for (const answer of [home, missingAsset, script, forwarded, badPath]) {
        expectSecurityHeaders(answer, "self");
      }
    });

    it("serves index.html as no-cache, and a missing asset as a 404, never the app (AC18)", async () => {
      const home = await send(APP_URL, { path: "/" });
      const missingAsset = await send(APP_URL, { path: "/assets/x.js" });

      expect(home.headers["cache-control"]).toBe("no-cache");
      expect(missingAsset.status).toBe(404);
      expect(missingAsset.body).not.toContain('<div id="root">');
    });

    it("forwards /api/… and /health/ready, and nothing else (AC18)", async () => {
      const before = stub.received.length;

      const ping = await send(APP_URL, { path: "/api/v1/ping" });
      const ready = await send(APP_URL, { path: "/health/ready" });
      await send(APP_URL, { path: "/health" });

      expect([ping.status, ready.status]).toEqual([200, 200]);
      expect(receivedSince(before)).toEqual(["/api/v1/ping", "/health/ready"]);
    });

    it.each(["/api/../x", "/api/%2e%2e/x", "/api/..%2fx"])(
      "refuses %s with 400, and sends nothing outside /api/ (AC18)",
      async (path) => {
        const before = stub.received.length;

        const answer = await send(APP_URL, { path });

        expect(answer.status).toBe(400);
        expect(errorCode(answer)).toBe("bad_path");
        expect(receivedSince(before).filter((url) => !url.startsWith("/api/"))).toEqual([]);
      },
    );

    it("drops Cookie and unknown headers, and appends the client to X-Forwarded-For (AC18)", async () => {
      const before = stub.received.length;

      await send(APP_URL, {
        path: "/api/v1/ping",
        headers: { Cookie: "session=1", "X-Evil": "1", "X-Forwarded-For": "203.0.113.7" },
      });

      const [request] = stub.received.slice(before);
      expect(request?.headers.cookie).toBeUndefined();
      expect(request?.headers["x-evil"]).toBeUndefined();
      const forwardedFor = String(request?.headers["x-forwarded-for"]);
      expect(forwardedFor.startsWith("203.0.113.7,")).toBe(true);
      expect(endsWithLoopback(forwardedFor), forwardedFor).toBe(true);
    });

    it.each([false, true])(
      "answers an 11 MB body with 413 in the error shape, chunked: %s (AC18)",
      async (chunked) => {
        const answer = await send(APP_URL, {
          method: "POST",
          path: "/api/v1/upload",
          headers: { "Content-Type": "application/octet-stream" },
          body: Buffer.alloc(11 * 1024 * 1024),
          chunked,
        });

        expect(answer.status).toBe(413);
        expect(errorCode(answer)).toBe("payload_too_large");
      },
    );

    it("answers an API slower than API_TIMEOUT_MS with 504 api_timeout (AC18)", async () => {
      const answer = await send(APP_URL, { path: "/api/v1/slow" });

      expect(answer.status).toBe(504);
      expect(errorCode(answer)).toBe("api_timeout");
    });

    it("answers a stopped API with 502 api_unreachable (AC18)", async () => {
      await stub.stop();

      const answer = await send(APP_URL, { path: "/api/v1/ping" });

      expect(answer.status).toBe(502);
      expect(errorCode(answer)).toBe("api_unreachable");
    });

    it("refuses to start without API_URL, naming it (AC18)", async () => {
      const started = await runWithout(root, "docker", ["run", "--rm", IMAGE], [], 60_000);

      expect(started.timedOut).toBe(false);
      expect(started.exitCode).not.toBe(0);
      expect(started.output).toContain("API_URL");
    });
  },
);
