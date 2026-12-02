// AC18 and light's part of AC19, on a machine whose Docker runs Linux containers
// in a VM (Docker Desktop on Windows or macOS), where `--network host` does not
// share the host's loopback and `docker.test.ts` therefore cannot run.
//
// Differences from `docker.test.ts`: the container's port is published, the
// stub API listens on every interface and is reached at the host's IPv4 address as the container sees it,
// and the client address the stub sees is Docker's gateway, not loopback.
// Run it with `MOARCH_WEB_DOCKER_DESKTOP=1`.
import { readFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { createServer as createTlsServer, type Server as TlsServer } from "node:https";
import type { AddressInfo } from "node:net";
import { join } from "node:path";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { errorCode, expectSecurityHeaders, firstScriptPath, send } from "./probes.ts";
import {
  FRAMEWORK,
  moarchWeb,
  mustRun,
  run,
  runWithout,
  workspace,
  type ReceivedRequest,
} from "./support.ts";

const IMAGE = "moarch-web-scaffold-light-desktop";
const CONTAINER = "moarch-web-scaffold-light-desktop";
const APP_PORT = 18080;
const APP_URL = `http://localhost:${String(APP_PORT)}`;

/** A stub API on every interface, so the container can reach it through the host. */
class WideStubApi {
  readonly received: ReceivedRequest[] = [];
  private server: Server | undefined;

  async start(): Promise<number> {
    this.server = createServer((request, response) => {
      let bodyBytes = 0;
      request.on("data", (chunk: Buffer) => {
        bodyBytes += chunk.byteLength;
      });
      request.on("end", () => {
        this.received.push({
          method: request.method ?? "",
          url: request.url ?? "",
          headers: request.headers,
          bodyBytes,
        });
        if (request.url === "/api/v1/slow") {
          setTimeout(() => response.end("{}"), 5_000);
          return;
        }
        response.setHeader("Content-Type", "application/json");
        response.setHeader("Set-Cookie", "session=from-api");
        response.end(JSON.stringify({ status: "ok", url: request.url }));
      });
    });
    const server = this.server;
    await new Promise<void>((resolve) => server.listen(0, "0.0.0.0", resolve));
    return (server.address() as AddressInfo).port;
  }

  async stop(): Promise<void> {
    const server = this.server;
    if (server === undefined) {
      return;
    }
    server.closeAllConnections();
    await new Promise<void>((resolve) =>
      server.close(() => {
        resolve();
      }),
    );
  }
}

/**
 * The host's IPv4 address as the container sees it. `host.docker.internal` also
 * has an IPv6 address nothing listens on, and nginx would try it after a timeout
 * (see the multi-address note in the test report).
 */
async function dockerHostIpv4(cwd: string): Promise<string> {
  const lookup = await mustRun(cwd, "docker", [
    ...["run", "--rm", "--entrypoint", "getent", IMAGE],
    ...["ahostsv4", "host.docker.internal"],
  ]);
  const address = /^(\d+\.\d+\.\d+\.\d+)/.exec(lookup.trim())?.[1];
  if (address === undefined) {
    throw new Error(`host.docker.internal has no IPv4 address:\n${lookup}`);
  }
  return address;
}

async function waitForContainer(url: string = APP_URL): Promise<void> {
  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline) {
    try {
      await fetch(url, { signal: AbortSignal.timeout(2_000) });
      return;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
  }
  throw new Error(`The container did not answer at ${url} within a minute.`);
}

/** The host name the https stub is reached by, so nginx has a name to send as SNI. */
const TLS_HOST = "api.test";

/**
 * An https stub API with a self-signed certificate for `api.test`, which no
 * authority in the image's trust store signed. It records the server name
 * each handshake asks for, before the client decides whether to trust it.
 */
class TlsStubApi {
  readonly serverNames: string[] = [];
  answered = 0;
  private server: TlsServer | undefined;

  async start(folder: string): Promise<number> {
    await mustRun(folder, "openssl", [
      ...["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "1"],
      ...["-keyout", "stub-key.pem", "-out", "stub-cert.pem"],
      ...["-subj", `/CN=${TLS_HOST}`, "-addext", `subjectAltName=DNS:${TLS_HOST}`],
    ]);
    const key = readFileSync(join(folder, "stub-key.pem"));
    const cert = readFileSync(join(folder, "stub-cert.pem"));
    this.server = createTlsServer(
      {
        key,
        cert,
        SNICallback: (serverName, callback): void => {
          this.serverNames.push(serverName);
          callback(null);
        },
      },
      (_request, response) => {
        this.answered += 1;
        response.setHeader("Content-Type", "application/json");
        response.end(JSON.stringify({ status: "ok" }));
      },
    );
    const server = this.server;
    await new Promise<void>((resolve) => server.listen(0, "0.0.0.0", resolve));
    return (server.address() as AddressInfo).port;
  }

  async stop(): Promise<void> {
    const server = this.server;
    if (server === undefined) {
      return;
    }
    server.closeAllConnections();
    await new Promise<void>((resolve) =>
      server.close(() => {
        resolve();
      }),
    );
  }
}

describe.runIf(
  FRAMEWORK === "vite" &&
    process.platform !== "linux" &&
    process.env["MOARCH_WEB_DOCKER_DESKTOP"] === "1",
)("the light Docker image, on Docker Desktop", () => {
  const stub = new WideStubApi();
  let root = "";

  beforeAll(async () => {
    const parent = workspace();
    const init = await moarchWeb(parent, ["init", "shop", "--framework", "vite", "--all"]);
    expect(init.exitCode, init.output).toBe(0);
    root = join(parent, "shop");
    await mustRun(root, "docker", ["build", "--tag", IMAGE, "."]);
    const port = await stub.start();
    const hostAddress = await dockerHostIpv4(root);
    await run(root, "docker", ["rm", "--force", CONTAINER]);
    await mustRun(root, "docker", [
      ...["run", "--detach", "--rm", "--name", CONTAINER],
      ...["--publish", `${String(APP_PORT)}:8080`],
      ...["--env", `API_URL=http://${hostAddress}:${String(port)}`],
      ...["--env", "API_TIMEOUT_MS=1000", IMAGE],
    ]);
    await waitForContainer();
  }, 600_000);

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
    const ready = await send(APP_URL, { path: "/health/ready" });
    const badPath = await send(APP_URL, { path: "/api/../x" });
    const unknownRoute = await send(APP_URL, { path: "/no/such/route" });
    const tooBig = await send(APP_URL, {
      method: "POST",
      path: "/api/v1/upload",
      body: Buffer.alloc(11 * 1024 * 1024),
    });

    expect([home.status, missingAsset.status, script.status, forwarded.status]).toEqual([
      200, 404, 200, 200,
    ]);
    expect(tooBig.status).toBe(413);
    for (const answer of [
      home,
      missingAsset,
      script,
      forwarded,
      ready,
      badPath,
      unknownRoute,
      tooBig,
    ]) {
      expectSecurityHeaders(answer, "self");
    }
  });

  it("serves index.html as no-cache, and a missing asset as a 404, never the app (AC18)", async () => {
    const home = await send(APP_URL, { path: "/" });
    const missingAsset = await send(APP_URL, { path: "/assets/x.js" });
    const script = await send(APP_URL, { path: firstScriptPath(home) });

    expect(home.headers["cache-control"]).toBe("no-cache");
    expect(script.headers["cache-control"]).toBe("public, max-age=31536000, immutable");
    expect(missingAsset.status).toBe(404);
    expect(missingAsset.body).not.toContain('<div id="root">');
  });

  it("does not let a cache keep a missing asset's 404 for a year", async () => {
    const missingAsset = await send(APP_URL, { path: "/assets/x.js" });

    expect(missingAsset.headers["cache-control"] ?? "").not.toContain("immutable");
  });

  it("forwards /api/… and /health/ready, and nothing else (AC18)", async () => {
    const before = stub.received.length;

    const ping = await send(APP_URL, { path: "/api/v1/ping?x=1" });
    const ready = await send(APP_URL, { path: "/health/ready" });
    await send(APP_URL, { path: "/health" });

    expect([ping.status, ready.status]).toEqual([200, 200]);
    expect(receivedSince(before)).toEqual(["/api/v1/ping?x=1", "/health/ready"]);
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

  it.each(["/api/v1/files/a%2Fb", "/api/v1/search/50%2E5"])(
    "forwards %s as it was sent, as medium and heavy do (U27)",
    async (path) => {
      const before = stub.received.length;

      const answer = await send(APP_URL, { path });

      expect(answer.status).toBe(200);
      expect(receivedSince(before)).toEqual([path]);
    },
  );

  it("serves an app path with an encoded slash as the app, not as a bad API path", async () => {
    const before = stub.received.length;

    const answer = await send(APP_URL, { path: "/files/a%2Fb" });

    expect(answer.status).toBe(200);
    expect(answer.body).toContain('<div id="root">');
    expect(receivedSince(before)).toEqual([]);
  });

  it("drops Cookie and unknown headers, and appends the client to X-Forwarded-For (AC18)", async () => {
    const before = stub.received.length;

    await send(APP_URL, {
      path: "/api/v1/ping",
      headers: {
        Cookie: "session=1",
        "X-Evil": "1",
        Authorization: "Bearer x",
        "X-Forwarded-For": "203.0.113.7",
        "X-Request-ID": "bad id with spaces",
      },
    });

    const [request] = stub.received.slice(before);
    expect(request?.headers.cookie).toBeUndefined();
    expect(request?.headers.authorization).toBeUndefined();
    expect(request?.headers["x-evil"]).toBeUndefined();
    const forwardedFor = String(request?.headers["x-forwarded-for"]);
    expect(forwardedFor.startsWith("203.0.113.7, ")).toBe(true);
    expect(forwardedFor.split(",").length).toBe(2);
    expect(request?.headers["x-request-id"]).toMatch(/^[A-Za-z0-9._-]{1,128}$/);
  });

  it.each([false, true])(
    "answers an 11 MB body with 413 in the error shape, chunked: %s (AC18)",
    async (chunked) => {
      const before = stub.received.length;

      const answer = await send(APP_URL, {
        method: "POST",
        path: "/api/v1/upload",
        headers: { "Content-Type": "application/octet-stream" },
        body: Buffer.alloc(11 * 1024 * 1024),
        chunked,
      });

      expect(answer.status).toBe(413);
      expect(errorCode(answer)).toBe("payload_too_large");
      expect(answer.headers["x-request-id"]).toBeDefined();
      expect(receivedSince(before)).toEqual([]);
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

  it.each([
    [
      "an API_URL that carries nginx directives",
      "API_URL=http://127.0.0.1:9; return 200 pwned",
      "API_URL",
    ],
    ["an API_TIMEOUT_MS of 0", "API_TIMEOUT_MS=0", "API_TIMEOUT_MS"],
  ])("refuses to start with %s, naming it", async (_case, setting, named) => {
    const name = `${CONTAINER}-refused`;
    const started = await runWithout(
      root,
      "docker",
      [
        ...["run", "--rm", "--name", name],
        ...["--env", "API_URL=http://127.0.0.1:9", "--env", setting, IMAGE],
      ],
      [],
      30_000,
    );
    await run(root, "docker", ["rm", "--force", name]);

    expect(started.timedOut).toBe(false);
    expect(started.exitCode).not.toBe(0);
    expect(started.output).toContain(named);
  });

  // EDITH round 3, for the test report's F2 (Vision's V17): with several
  // addresses behind the API's host name, a timed-out GET must still be 504
  // api_timeout at once, not retried on the next address and answered 502.
  describe("with an API_URL whose host name has several addresses", () => {
    const MULTI_CONTAINER = `${CONTAINER}-multi`;
    const MULTI_APP_URL = "http://localhost:18082";
    const TIMEOUT_MS = 1_000;
    const slowStub = new WideStubApi();

    beforeAll(async () => {
      const port = await slowStub.start();
      await run(root, "docker", ["rm", "--force", MULTI_CONTAINER]);
      await mustRun(root, "docker", [
        ...["run", "--detach", "--rm", "--name", MULTI_CONTAINER],
        ...["--publish", "18082:8080"],
        ...["--env", `API_URL=http://host.docker.internal:${String(port)}`],
        ...["--env", `API_TIMEOUT_MS=${String(TIMEOUT_MS)}`, IMAGE],
      ]);
      await waitForContainer(MULTI_APP_URL);
    }, 120_000);

    afterAll(async () => {
      await run(root, "docker", ["stop", MULTI_CONTAINER]);
      await slowStub.stop();
    });

    it("has more than one address for host.docker.internal (the case's premise)", async () => {
      const lookup = await mustRun(root, "docker", [
        ...["run", "--rm", "--entrypoint", "getent", IMAGE],
        ...["ahosts", "host.docker.internal"],
      ]);
      const addresses = new Set(
        lookup
          .split("\n")
          .map((line) => line.trim().split(/\s+/)[0] ?? "")
          .filter((address) => address !== ""),
      );

      expect(addresses.size, lookup).toBeGreaterThan(1);
    });

    it("answers a GET the API is too slow for with 504 api_timeout, without trying the next address", async () => {
      const startedAt = Date.now();

      const answer = await send(MULTI_APP_URL, { path: "/api/v1/slow" });

      const waitedMs = Date.now() - startedAt;
      expect(answer.status).toBe(504);
      expect(errorCode(answer)).toBe("api_timeout");
      expect(waitedMs).toBeLessThan(2 * TIMEOUT_MS);
    });
  });

  describe("with an https API_URL", () => {
    const TLS_CONTAINER = `${CONTAINER}-tls`;
    const TLS_APP_URL = "http://localhost:18081";
    const tlsStub = new TlsStubApi();

    beforeAll(async () => {
      const port = await tlsStub.start(root);
      const hostAddress = await dockerHostIpv4(root);
      await run(root, "docker", ["rm", "--force", TLS_CONTAINER]);
      await mustRun(root, "docker", [
        ...["run", "--detach", "--rm", "--name", TLS_CONTAINER],
        ...["--publish", "18081:8080"],
        ...["--add-host", `${TLS_HOST}:${hostAddress}`],
        ...["--env", `API_URL=https://${TLS_HOST}:${String(port)}`],
        ...["--env", "API_TIMEOUT_MS=2000", IMAGE],
      ]);
      await waitForContainer(TLS_APP_URL);
    }, 120_000);

    afterAll(async () => {
      await run(root, "docker", ["stop", TLS_CONTAINER]);
      await tlsStub.stop();
    });

    it("names the API's host in the TLS handshake (SNI)", async () => {
      await send(TLS_APP_URL, { path: "/api/v1/ping" });

      expect(tlsStub.serverNames).toContain(TLS_HOST);
    });

    it("refuses an API whose certificate no trusted authority signed, with 502", async () => {
      const answer = await send(TLS_APP_URL, { path: "/api/v1/ping" });

      expect(answer.status).toBe(502);
      expect(errorCode(answer)).toBe("api_unreachable");
      expect(tlsStub.answered).toBe(0);
    });
  });
});
