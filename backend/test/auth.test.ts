import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { test } from "node:test";
import { createApp } from "../src/app.js";
import { createPool } from "../src/db.js";
import { migrate } from "../src/migrations.js";

test("isolated PostgreSQL authentication lifecycle", { skip: !process.env.TEST_DATABASE_URL }, async () => {
  const pool = createPool(true);
  const identity = `test-${randomUUID()}@example.invalid`;
  const origin = "http://127.0.0.1:5173";
  await migrate(pool);
  await migrate(pool);
  const server = createApp({ pool, auth: { origin, secure: false }, log: () => {} }).listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert(address && typeof address === "object");
  const base = `http://127.0.0.1:${address.port}/api/auth`;
  const password = "temporary-test-password";
  const post = (path: string, body: object, cookie?: string, source = origin) => fetch(base + path, {
    method: "POST",
    headers: {
      Origin: source,
      "X-Starter-Request": "1",
      "Content-Type": "application/json",
      ...(cookie && { Cookie: cookie }),
    },
    body: JSON.stringify(body),
  });
  try {
    assert.equal((await post("/register", {}, undefined, "https://different.example")).status, 403);
    assert.equal((await fetch(base + "/me")).status, 401);
    assert.equal((await fetch(base + "/admin")).status, 401);
    const registration = await post("/register", { email: identity.toUpperCase(), password, displayName: " Test ", role: "admin" });
    assert.equal(registration.status, 201);
    const registered = await registration.json();
    assert.equal(registered.user.role, "user");
    assert.equal(registered.user.email, identity);
    assert.equal((await post("/login", { email: identity, password: "wrong-password" })).status, 401);

    const login = await post("/login", { email: identity, password, keepSignedIn: true });
    assert.equal(login.status, 200);
    const issued = login.headers.get("set-cookie");
    assert(issued);
    assert.match(issued, /HttpOnly/);
    assert.match(issued, /SameSite=Lax/);
    assert.match(issued, /Max-Age=604800/);
    const cookie = issued.split(";")[0];
    const authenticated = await fetch(base + "/me", { headers: { Cookie: cookie } });
    assert.equal(authenticated.status, 200);
    assert.equal((await authenticated.json()).user.id, registered.user.id);
    assert.equal((await fetch(base + "/admin", { headers: { Cookie: cookie } })).status, 403);
    await pool.query("UPDATE users SET role = 'admin' WHERE id = $1", [registered.user.id]);
    assert.equal((await fetch(base + "/admin", { headers: { Cookie: cookie } })).status, 200);
    const rotated = await post("/login", { email: identity, password, keepSignedIn: false }, cookie);
    const rotatedHeader = rotated.headers.get("set-cookie");
    assert(rotatedHeader);
    assert.doesNotMatch(rotatedHeader, /Max-Age=|Expires=/i);
    const nextCookie = rotatedHeader.split(";")[0];
    assert(nextCookie && nextCookie !== cookie);
    assert.equal((await fetch(base + "/me", { headers: { Cookie: cookie } })).status, 401);
    const secondLogin = await post("/login", { email: identity, password });
    assert.match(secondLogin.headers.get("set-cookie") ?? "", /Max-Age=604800/);
    const secondCookie = secondLogin.headers.get("set-cookie")?.split(";")[0];
    assert(secondCookie);
    for (const newPassword of ["abc1!", "temporary-password!", "temporarypassword1"]) {
      assert.equal((await post("/password", { currentPassword: password, newPassword }, nextCookie)).status, 400);
    }
    const newPassword = "temporary-replacement-password1!";
    const update = await post("/password", { currentPassword: password, newPassword }, nextCookie);
    assert.equal(update.status, 204);
    const renewedHeader = update.headers.get("set-cookie");
    assert(renewedHeader);
    assert.doesNotMatch(renewedHeader, /Max-Age=|Expires=/i);
    const renewedCookie = renewedHeader.split(";")[0];
    assert(renewedCookie && renewedCookie !== nextCookie);
    for (const invalid of [nextCookie, secondCookie]) {
      assert.equal((await fetch(base + "/me", { headers: { Cookie: invalid } })).status, 401);
    }
    assert.equal((await fetch(base + "/me", { headers: { Cookie: renewedCookie } })).status, 200);
    assert.equal((await post("/login", { email: identity, password })).status, 401);
    await pool.query("UPDATE sessions SET expires_at = now() - interval '1 second' WHERE user_id = $1", [registered.user.id]);
    assert.equal((await fetch(base + "/me", { headers: { Cookie: renewedCookie } })).status, 401);
    assert.equal((await post("/logout", {}, renewedCookie)).status, 204);
  } finally {
    server.close();
    await once(server, "close");
    try { await pool.query("DELETE FROM users WHERE email = $1", [identity]); }
    finally { await pool.end(); }
  }
});
