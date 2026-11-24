import assert from "node:assert/strict";
import { once } from "node:events";
import { test } from "node:test";
import { createApp } from "../src/app.js";

test("API status, request ID, input errors and development routes", async () => {
  for (const development of [true, false]) {
    const entries: object[] = [];
    const server = createApp({ development, log: (entry) => entries.push(entry) }).listen(0, "127.0.0.1");
    await once(server, "listening");
    const address = server.address();
    assert(address && typeof address === "object");
    const base = `http://127.0.0.1:${address.port}/api`;
    try {
      const health = await fetch(`${base}/health`);
      assert.equal(health.status, 200);
      assert.deepEqual(await health.json(), { status: "ok" });
      assert.equal(health.headers.get("x-content-type-options"), "nosniff");

      const cases = development ? [
        { path: "/missing", status: 404, code: "API_NOT_FOUND" },
        { path: "/dev/error", status: 500, code: "INTERNAL_ERROR" },
        { path: "/dev/echo", body: "{}", status: 400, code: "INVALID_INPUT" },
        { path: "/dev/echo", body: "{", status: 400, code: "INVALID_JSON" },
        { path: "/dev/echo", body: JSON.stringify({ message: "x".repeat(33000) }), status: 413, code: "BODY_TOO_LARGE" },
      ] : [{ path: "/dev/error", status: 404, code: "API_NOT_FOUND" }];

      for (const { path, body, status, code } of cases) {
        const response = await fetch(base + path, body === undefined
          ? undefined
          : { method: "POST", body, headers: { "Content-Type": "application/json" } });
        assert.equal(response.status, status);
        const result = await response.text();
        assert.doesNotMatch(result, /Internal sample error/);
        const { error } = JSON.parse(result);
        assert.equal(error.code, code);
        assert.equal(error.requestId, response.headers.get("x-request-id"));
        assert(entries.some((entry) => "requestId" in entry && entry.requestId === error.requestId));
      }
    } finally {
      server.close();
      await once(server, "close");
    }
  }
});
