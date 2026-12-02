import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { test } from "node:test";
import { createApp } from "../src/app.js";
import { createPool } from "../src/db.js";
import { migrate } from "../src/migrations.js";

test("Naver login checks the OAuth state and reuses the same account", { skip: !process.env.TEST_DATABASE_URL }, async (t) => {
  const pool = createPool(true);
  const subject = randomUUID();
  const fallbackSubject = randomUUID();
  let naverSubject = subject;
  let naverNickname: string | undefined = "  네이버 책친구  ";
  t.after(async () => {
    try {
      await pool.query("DELETE FROM users WHERE id IN (SELECT user_id FROM social_identities WHERE provider = 'naver' AND subject IN ($1, $2))", [subject, fallbackSubject]);
    } finally {
      await pool.end();
    }
  });
  await migrate(pool);
  const origin = "http://localhost:5173";
  const redirectUri = origin + "/api/auth/naver/callback";
  const server = createApp({ pool, auth: {
    origin, secure: false, social: { naver: { clientId: "test-client", clientSecret: "test-secret" } },
  }, log: () => {} }).listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));
  const address = server.address();
  assert(address && typeof address === "object");
  const base = `http://127.0.0.1:${address.port}/api/auth`;
  const http = fetch;
  let expectedState: string | null = null;
  let exchanges = 0;
  let naverAccepted = true;
  t.mock.method(globalThis, "fetch", async (url: string, options: RequestInit) => {
    if (url === "https://nid.naver.com/oauth2.0/token") {
      assert.equal(options.method, "POST");
      assert.deepEqual(Object.fromEntries(options.body as URLSearchParams), {
        grant_type: "authorization_code", client_id: "test-client", client_secret: "test-secret",
        redirect_uri: redirectUri, code: "naver-code", state: expectedState,
      });
      exchanges++;
      return Response.json({ access_token: "naver-token" });
    }
    assert.equal(url, "https://openapi.naver.com/v1/nid/me");
    assert.deepEqual(options.headers, { Authorization: "Bearer naver-token" });
    return Response.json(naverAccepted
      ? { resultcode: "00", response: { id: naverSubject, nickname: naverNickname, email: "ignored@example.invalid" } }
      : { resultcode: "024", response: { id: subject } });
  });

  async function start() {
    const response = await http(base + "/naver/start", {
      method: "POST",
      headers: { Origin: origin, "X-Starter-Request": "1", "Content-Type": "application/json" },
      body: JSON.stringify({ returnTo: "/books?view=all#saved" }),
    });
    assert.equal(response.status, 200);
    const url = new URL((await response.json()).url);
    assert.equal(url.origin + url.pathname, "https://nid.naver.com/oauth2.0/authorize");
    assert.equal(url.searchParams.get("redirect_uri"), redirectUri);
    expectedState = url.searchParams.get("state");
    assert.match(expectedState ?? "", /^[a-f0-9]{64}$/);
    const cookie = response.headers.getSetCookie()[0].split(";")[0];
    return { state: expectedState, cookie };
  }

  function callback(state: string | null, cookie: string) {
    return http(base + `/naver/callback?state=${state}&code=naver-code`, {
      headers: { Cookie: cookie }, redirect: "manual",
    });
  }

  const invalid = await start();
  assert.equal((await callback("wrong-state", invalid.cookie)).headers.get("location"), origin + "/login?naver=expired");
  assert.equal(exchanges, 0);

  naverAccepted = false;
  const denied = await start();
  const failed = await callback(denied.state, denied.cookie);
  assert.equal(failed.headers.get("location"), origin + "/login?naver=failed");
  assert(!failed.headers.getSetCookie().some((value) => value.startsWith("starter_session=")));

  naverAccepted = true;
  async function login() {
    const attempt = await start();
    const response = await callback(attempt.state, attempt.cookie);
    assert.equal(response.status, 303);
    assert.equal(response.headers.get("location"), origin + "/books?view=all#saved");
    const session = response.headers.getSetCookie().find((value) => value.startsWith("starter_session="));
    assert(session);
    const me = await http(base + "/me", { headers: { Cookie: session.split(";")[0] } });
    assert.equal(me.status, 200);
    return (await me.json()).user;
  }

  const first = await login();
  assert.equal(first.email, null);
  assert.equal(first.display_name, "네이버 책친구");
  naverNickname = "바뀐 별명";
  const returning = await login();
  assert.equal(returning.id, first.id);
  assert.equal(returning.display_name, first.display_name);
  const links = await pool.query("SELECT user_id FROM social_identities WHERE provider = 'naver' AND subject = $1", [subject]);
  assert.deepEqual(links.rows, [{ user_id: first.id }]);

  naverSubject = fallbackSubject;
  naverNickname = undefined;
  assert.equal((await login()).display_name, "네이버 독자");
});
