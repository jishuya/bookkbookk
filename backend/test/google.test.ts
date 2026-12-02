import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { once } from "node:events";
import { test } from "node:test";
import { createApp } from "../src/app.js";
import { createPool } from "../src/db.js";
import { migrate } from "../src/migrations.js";

test("Google login binds the OAuth code to the browser and keeps the first display name", { skip: !process.env.TEST_DATABASE_URL }, async (t) => {
  const pool = createPool(true);
  const subject = randomUUID();
  const fallbackSubject = randomUUID();
  t.after(async () => {
    try {
      await pool.query("DELETE FROM users WHERE id IN (SELECT user_id FROM social_identities WHERE provider = 'google' AND subject IN ($1, $2))", [subject, fallbackSubject]);
    } finally {
      await pool.end();
    }
  });
  await migrate(pool);
  const origin = "http://localhost:5173";
  const redirectUri = origin + "/api/auth/google/callback";
  const server = createApp({ pool, auth: {
    origin, secure: false, social: { google: { clientId: "test-client", clientSecret: "test-secret" } },
  }, log: () => {} }).listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));
  const address = server.address();
  assert(address && typeof address === "object");
  const base = `http://127.0.0.1:${address.port}/api/auth`;
  const http = fetch;
  let expectedChallenge: string | null = null;
  let exchanges = 0;
  let profile: { sub?: string; name?: string; email?: string } = { sub: subject, name: "  Google 책친구  ", email: "ignored@example.invalid" };

  t.mock.method(globalThis, "fetch", async (url: string, options: RequestInit) => {
    if (url === "https://oauth2.googleapis.com/token") {
      assert.equal(options.method, "POST");
      const { code_verifier, ...body } = Object.fromEntries(options.body as URLSearchParams);
      assert.deepEqual(body, {
        grant_type: "authorization_code", client_id: "test-client", client_secret: "test-secret",
        redirect_uri: redirectUri, code: "google-code",
      });
      assert.match(code_verifier, /^[A-Za-z0-9_-]{43}$/);
      assert.equal(createHash("sha256").update(code_verifier).digest("base64url"), expectedChallenge);
      exchanges++;
      return Response.json({ access_token: "google-token" });
    }
    assert.equal(url, "https://openidconnect.googleapis.com/v1/userinfo");
    assert.deepEqual(options.headers, { Authorization: "Bearer google-token" });
    return Response.json(profile);
  });

  async function start() {
    const response = await http(base + "/google/start", {
      method: "POST",
      headers: { Origin: origin, "X-Starter-Request": "1", "Content-Type": "application/json" },
      body: JSON.stringify({ returnTo: "/books" }),
    });
    assert.equal(response.status, 200);
    const url = new URL((await response.json()).url);
    assert.equal(url.origin + url.pathname, "https://accounts.google.com/o/oauth2/v2/auth");
    assert.equal(url.searchParams.get("redirect_uri"), redirectUri);
    assert.equal(url.searchParams.get("scope"), "openid profile");
    assert.equal(url.searchParams.get("code_challenge_method"), "S256");
    expectedChallenge = url.searchParams.get("code_challenge");
    assert.match(expectedChallenge ?? "", /^[A-Za-z0-9_-]{43}$/);
    return { state: url.searchParams.get("state"), cookie: response.headers.getSetCookie()[0].split(";")[0] };
  }

  function callback(state: string | null, cookie: string) {
    return http(base + `/google/callback?state=${state}&code=google-code`, {
      headers: { Cookie: cookie }, redirect: "manual",
    });
  }

  const invalid = await start();
  assert.equal((await callback("wrong-state", invalid.cookie)).headers.get("location"), origin + "/login?google=expired");
  assert.equal(exchanges, 0);

  async function login() {
    const attempt = await start();
    const response = await callback(attempt.state, attempt.cookie);
    assert.equal(response.status, 303);
    assert.equal(response.headers.get("location"), origin + "/books");
    const session = response.headers.getSetCookie().find((value) => value.startsWith("starter_session="));
    assert(session);
    const me = await http(base + "/me", { headers: { Cookie: session.split(";")[0] } });
    assert.equal(me.status, 200);
    return (await me.json()).user;
  }

  const first = await login();
  assert.equal(first.email, null);
  assert.equal(first.display_name, "Google 책친구");
  profile = { sub: subject, name: "새 이름" };
  const returning = await login();
  assert.deepEqual(returning, first);
  const links = await pool.query("SELECT user_id FROM social_identities WHERE provider = 'google' AND subject = $1", [subject]);
  assert.deepEqual(links.rows, [{ user_id: first.id }]);

  profile = { sub: fallbackSubject };
  assert.equal((await login()).display_name, "Google 독자");
});
