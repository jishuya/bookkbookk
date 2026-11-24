import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { once } from "node:events";
import { test } from "node:test";
import { generateVAPIDKeys } from "web-push";
import { createApp } from "../src/app.js";
import { createPool } from "../src/db.js";
import { migrate } from "../src/migrations.js";

test("push subscription isolation, mocked delivery, throttling, and expiry", { skip: !process.env.TEST_DATABASE_URL }, async () => {
  const pool = createPool(true);
  await migrate(pool);
  const identities = [randomUUID(), randomUUID()].map((id) => `${id}@example.invalid`);
  const endpoint = `https://fcm.googleapis.com/fcm/send/${randomUUID()}`;
  const subscription = { endpoint, keys: { p256dh: generateVAPIDKeys().publicKey, auth: randomBytes(16).toString("base64url") } };
  const origin = "http://127.0.0.1:5173";
  const password = "local-temporary-password";
  let mode = "ok";
  let attempts = 0;
  const app = createApp({
    pool, auth: { origin, secure: false }, log: () => {},
    push: {
      publicKey: generateVAPIDKeys().publicKey,
      send: async (recipient, payload) => {
        assert.equal(recipient.endpoint, endpoint);
        assert.equal(payload.path, "/settings");
        attempts++;
        if (mode === "expired") throw { statusCode: 410 };
      },
    },
  });
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert(address && typeof address === "object");
  const base = `http://127.0.0.1:${address.port}/api`;
  const post = (path: string, body: object, cookie?: string) => fetch(base + path, {
    method: "POST",
    headers: { Origin: origin, "X-Starter-Request": "1", "Content-Type": "application/json", ...(cookie && { Cookie: cookie }) },
    body: JSON.stringify(body),
  });
  try {
    const sessions = [];
    for (const email of identities) {
      assert.equal((await post("/auth/register", { email, password, displayName: "Push test" })).status, 201);
      const login = await post("/auth/login", { email, password });
      const cookie = login.headers.get("set-cookie")?.split(";")[0];
      assert(cookie);
      sessions.push(cookie);
    }
    const [owner, other] = sessions;
    assert.equal((await post("/push/subscribe", subscription)).status, 401);
    assert.equal((await post("/push/subscribe", { ...subscription, endpoint: "https://untrusted.example/send/abc" }, owner)).status, 400);
    assert.equal((await post("/push/subscribe", subscription, owner)).status, 204);
    assert.equal((await post("/push/subscribe", subscription, other)).status, 409);
    assert.deepEqual(await (await post("/push/status", { endpoint }, other)).json(), { registered: false });
    assert.equal((await post("/push/unsubscribe", { endpoint }, other)).status, 204);
    const payload = { endpoint, title: "Test", body: "Push test", path: "/settings" };
    assert.equal((await post("/push/test", payload, owner)).status, 403);
    await pool.query("UPDATE users SET role = 'admin' WHERE email = ANY($1::text[])", [identities]);
    assert.equal((await post("/push/test", payload, other)).status, 404);
    assert.equal((await post("/push/test", payload, owner)).status, 204);
    mode = "expired";
    assert.equal((await post("/push/test", payload, owner)).status, 410);
    assert.equal((await post("/push/test", payload, owner)).status, 429);
    assert.equal(attempts, 2);
    assert.deepEqual(await (await post("/push/status", { endpoint }, owner)).json(), { registered: false });
    assert.equal((await post("/push/subscribe", subscription, owner)).status, 204);
    assert.equal((await post("/auth/logout", {}, owner)).status, 204);
    assert.equal((await post("/push/subscribe", subscription, other)).status, 204);
  } finally {
    server.close();
    await once(server, "close");
    try { await pool.query("DELETE FROM users WHERE email = ANY($1::text[])", [identities]); }
    finally { await pool.end(); }
  }
});
