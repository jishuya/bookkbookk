import assert from "node:assert/strict";
import { once } from "node:events";
import { test } from "node:test";
import { createApp } from "../src/app.js";
import { createPool } from "../src/db.js";
import { migrate } from "../src/migrations.js";

test("Kakao callback checks state and reuses the account across logins", { skip: !process.env.TEST_DATABASE_URL }, async (t) => {
  const pool = createPool(true);
  const id = "9223372036854775709";
  const fallbackId = "9223372036854775710";
  let kakaoProfile = `"id":${id},"kakao_account":{"profile":{"nickname":"  책읽는 고양이  "}}`;
  t.after(async () => {
    try { await pool.query("DELETE FROM users WHERE id IN (SELECT user_id FROM social_identities WHERE provider = 'kakao' AND subject IN ($1, $2))", [id, fallbackId]); }
    finally { await pool.end(); }
  });
  await migrate(pool);
  const origin = "http://127.0.0.1:5173";
  const auth = { origin, secure: false, registration: true, social: { kakao: { clientId: "test-key", clientSecret: "test-secret" } } };
  const server = createApp({ pool, auth, log: () => {} }).listen(0, "127.0.0.1");
  t.after(() => new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));
  await once(server, "listening");
  const address = server.address();
  assert(address && typeof address === "object");
  const base = `http://127.0.0.1:${address.port}/api/auth`;
  const http = fetch;
  let exchanges = 0;
  t.mock.method(globalThis, "fetch", async (url: string, options: RequestInit) => {
    if (url === "https://kauth.kakao.com/oauth/token") {
      const body = options.body as URLSearchParams;
      assert.equal(body.get("redirect_uri"), origin + "/api/auth/kakao/callback");
      assert.equal(body.get("client_secret"), "test-secret");
      exchanges++;
      return Response.json({ access_token: "test-access-token" });
    }
    const endpoint = new URL(url);
    assert.equal(endpoint.origin + endpoint.pathname, "https://kapi.kakao.com/v2/user/me");
    assert.equal(endpoint.searchParams.get("property_keys"), '["kakao_account.profile"]');
    assert.deepEqual(options.headers, { Authorization: "Bearer test-access-token" });
    return new Response(`{${kakaoProfile}}`);
  });

  async function start(returnTo = "/books?view=shelf#top") {
    const response = await http(base + "/kakao/start", {
      method: "POST",
      headers: { Origin: origin, "X-Starter-Request": "1", "Content-Type": "application/json" },
      body: JSON.stringify({ returnTo }),
    });
    assert.equal(response.status, 200);
    const cookie = response.headers.getSetCookie()[0];
    assert.match(cookie, /HttpOnly; SameSite=Lax/);
    const url = new URL((await response.json()).url);
    assert.equal(url.origin, "https://kauth.kakao.com");
    assert.equal(url.searchParams.get("redirect_uri"), origin + "/api/auth/kakao/callback");
    return { cookie: cookie.split(";")[0], state: url.searchParams.get("state") };
  }
  async function callback(cookie: string, query: string) {
    const response = await http(base + "/kakao/callback?" + query, { headers: { Cookie: cookie }, redirect: "manual" });
    assert.equal(response.status, 303);
    return response;
  }

  const first = await start();
  const badState = await callback(first.cookie, "state=wrong&code=ignored");
  assert.equal(badState.headers.get("location"), origin + "/login?kakao=expired");
  const cancelled = await callback(first.cookie, `state=${first.state}&error=access_denied`);
  assert.equal(cancelled.headers.get("location"), origin + "/login?kakao=cancelled");
  assert.equal(exchanges, 0);

  auth.registration = false;
  const closed = await start();
  assert.equal((await callback(closed.cookie, `state=${closed.state}&code=test-code`)).headers.get("location"),
    origin + "/login?kakao=registration");
  auth.registration = true;

  async function login(returnTo?: string, previousCookie?: string) {
    const attempt = await start(returnTo);
    const response = await callback([attempt.cookie, previousCookie].filter(Boolean).join("; "), `state=${attempt.state}&code=test-code`);
    const issued = response.headers.getSetCookie().find((value) => value.startsWith("starter_session="));
    assert(issued);
    assert.match(issued, /Max-Age=604800/);
    const cookie = issued.split(";")[0];
    const me = await http(base + "/me", { headers: { Cookie: cookie } });
    assert.equal(me.status, 200);
    return { user: (await me.json()).user, location: response.headers.get("location"), cookie };
  }

  const signedIn = await login();
  assert.equal(signedIn.location, origin + "/books?view=shelf#top");
  assert.equal(signedIn.user.email, null);
  assert.equal(signedIn.user.display_name, "책읽는 고양이");
  const updated = await http(base + "/profile", {
    method: "POST",
    headers: { Origin: origin, "X-Starter-Request": "1", "Content-Type": "application/json", Cookie: signedIn.cookie },
    body: JSON.stringify({ displayName: "내 이름" }),
  });
  assert.equal(updated.status, 200);
  auth.registration = false;
  const returning = await login("//external.example", signedIn.cookie);
  assert.equal(returning.location, origin + "/");
  assert.equal(returning.user.id, signedIn.user.id);
  assert.equal(returning.user.display_name, "내 이름");
  assert.equal((await http(base + "/me", { headers: { Cookie: signedIn.cookie } })).status, 401);

  auth.registration = true;
  kakaoProfile = `"id":${fallbackId}`;
  const fallback = await login();
  assert.equal(fallback.user.display_name, "카카오 독자");
});
