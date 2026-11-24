import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { once } from "node:events";
import { test } from "node:test";
import { generateVAPIDKeys } from "web-push";
import { createApp } from "../src/app.js";
import { createPool } from "../src/db.js";
import { migrate } from "../src/migrations.js";
import { deliverReminders, reminderThreshold } from "../src/reminders.js";
import type { MailMessage } from "../src/mail.js";

const day = 86_400_000;
const pixel = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aGZsAAAAASUVORK5CYII=";

test("reminder windows use the latest elapsed milestone", () => {
  for (const [elapsed, expected] of [[2.999, undefined], [3, 3], [7, 7], [14, 14], [45, 30]]) {
    assert.equal(reminderThreshold(elapsed! * day), expected);
  }
});

test("verified account, reading transactions, media isolation, furniture, and missed-visit delivery", {
  skip: !process.env.TEST_DATABASE_URL,
}, async () => {
  const pool = createPool(true);
  await migrate(pool);
  const origin = "http://127.0.0.1:5173";
  const mailbox: MailMessage[] = [];
  const emails = [0, 1].map(() => `${randomUUID()}@example.invalid`);
  const password = "bookku-integration-password";
  const endpoint = "https://fcm.googleapis.com/fcm/send/" + randomUUID();
  const key = generateVAPIDKeys().publicKey;
  const sent: string[] = [];
  const send = async ({ endpoint: recipient }: { endpoint: string }) => { sent.push(recipient); };
  const app = createApp({ pool, auth: { origin, secure: false, sendMail: async (mail) => { mailbox.push(mail); } },
    push: { publicKey: key, send }, log: () => {} });
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert(address && typeof address === "object");
  const base = `http://127.0.0.1:${address.port}/api`;
  const post = (route: string, body: object, cookie = "") => fetch(base + route, { method: "POST", headers: {
    Origin: origin, Cookie: cookie, "Content-Type": "application/json", "X-Starter-Request": "1",
  }, body: JSON.stringify(body) });
  const get = (route: string, cookie: string) => fetch(base + route, { headers: { Cookie: cookie } });
  const token = () => new URLSearchParams(new URL(mailbox.at(-1)!.link).hash.slice(1)).get("token");
  const sessions: string[] = [];
  try {
    for (const email of emails) {
      assert.equal((await post("/auth/register", { email, password, displayName: "독서 기록 테스트" })).status, 201);
      assert.equal((await post("/auth/login", { email, password })).status, 403);
      const code = token();
      assert.equal((await post("/auth/verify-email", { token: code })).status, 204);
      assert.equal((await post("/auth/verify-email", { token: code })).status, 400);
      const login = await post("/auth/login", { email, password });
      assert.equal(login.status, 200);
      sessions.push(login.headers.get("set-cookie")!.split(";")[0]);
    }
    const [owner, other] = sessions;
    assert.equal((await get("/auth/admin", owner)).status, 403);
    const { user } = await (await get("/auth/me", owner)).json();
    const book = randomUUID();
    const bookBody = { id: book, title: "별빛 도서관", author: "테스트", pages: 50, cover: pixel };
    for (const result of await Promise.all([post("/bookku/books", bookBody, owner), post("/bookku/books", bookBody, owner)])) {
      assert.equal(result.status, 201, await result.text());
    }
    let data = await (await get("/bookku", owner)).json();
    assert.equal(data.books.length, 1);
    assert.equal((await get("/bookku/images/" + data.books[0].cover_id, owner)).headers.get("content-type"), "image/png");
    assert.equal((await get("/bookku/images/" + data.books[0].cover_id, other)).status, 404);
    const record = randomUUID();
    assert.equal((await post("/bookku/records", { id: record, book, lastPage: 10 }, other)).status, 404);
    const reading = { id: record, book, lastPage: 10, text: "첫 날", mood: "기뻐요", drawing: pixel, photo: pixel };
    for (const result of await Promise.all([post("/bookku/records", reading, owner), post("/bookku/records", reading, owner)])) {
      assert.equal(result.status, 204, await result.text());
    }
    const last = { id: randomUUID(), book, lastPage: 50 };
    assert.equal((await post("/bookku/records", last, owner)).status, 204);
    assert.equal((await post("/bookku/records", { ...reading, edit: true, lastPage: 12, photo: null }, owner)).status, 204);
    assert.equal((await post("/bookku/records", { id: randomUUID(), book, text: "감상만" }, owner)).status, 204);
    data = await (await get("/bookku", owner)).json();
    assert.equal(data.coins, 10);
    assert.equal(data.earnedDays, 1);
    assert.equal(data.books[0].current_page, 50);
    assert.deepEqual(data.records.map((entry: { pages_read: number }) => entry.pages_read), [0, 38, 12]);
    assert.equal(data.records[2].photo_id, null);
    assert.equal((await post("/bookku/featured", { slot: 2, book }, owner)).status, 204);
    assert.equal((await post("/bookku/furniture/buy", { item: "shelf-pink" }, owner)).status, 409);
    await pool.query(`INSERT INTO attendance_rewards (user_id, day)
      SELECT $1, current_date - n FROM generate_series(1, 20) AS n`, [user.id]);
    for (const result of await Promise.all([0, 1].map(() => post("/bookku/furniture/buy", { item: "shelf-pink" }, owner)))) {
      assert.equal(result.status, 204);
    }
    assert.equal((await post("/bookku/furniture/apply", { item: "shelf-pink" }, owner)).status, 204);
    data = await (await get("/bookku", owner)).json();
    assert.equal(data.coins, 30);
    assert.equal(data.room.shelf, "shelf-pink");
    assert.equal(data.books[0].featured_slot, 2);
    assert.equal(data.books[0].current_page, 50);

    const subscription = { endpoint, keys: { p256dh: key, auth: randomBytes(16).toString("base64url") } };
    assert.equal((await post("/push/subscribe", subscription, owner)).status, 204);
    assert.equal((await post("/bookku/visit", {}, owner)).status, 204);
    const at = Date.now();
    await pool.query("UPDATE visits SET last_visit = $2 WHERE user_id = $1", [user.id, new Date(at - 31 * day)]);
    await pool.query("UPDATE sessions SET expires_at = now() - interval '1 day' WHERE user_id = $1", [user.id]);
    await pool.query("DELETE FROM sessions WHERE user_id = $1 AND expires_at < now()", [user.id]);
    await Promise.all([deliverReminders(pool, send, new Date(at)), deliverReminders(pool, send, new Date(at))]);
    assert.deepEqual(sent, [endpoint]);
    const { rows: [delivery] } = await pool.query("SELECT threshold FROM reminder_deliveries WHERE endpoint = $1", [endpoint]);
    assert.equal(delivery.threshold, 30);
    const login = await post("/auth/login", { email: emails[0], password });
    const renewed = login.headers.get("set-cookie")!.split(";")[0];
    assert.equal((await post("/bookku/visit", {}, renewed)).status, 204);
    await deliverReminders(pool, send, new Date(at + 1000));
    assert.equal(sent.length, 1);
    await deliverReminders(pool, send, new Date(at + 4 * day));
    assert.equal(sent.length, 2);
    assert.equal((await post("/push/unsubscribe", { endpoint }, renewed)).status, 204);
    await deliverReminders(pool, send, new Date(at + 8 * day));
    assert.equal(sent.length, 2);

    assert.equal((await post("/auth/forgot-password", { email: emails[0] })).status, 204);
    const expired = token();
    await pool.query("UPDATE email_tokens SET expires_at = now() - interval '1 hour' WHERE user_id = $1", [user.id]);
    const newPassword = password + "-changed";
    assert.equal((await post("/auth/reset-password", { token: expired, password: newPassword })).status, 400);
    assert.equal((await post("/auth/forgot-password", { email: emails[0] })).status, 204);
    const reset = token();
    assert.equal((await post("/auth/reset-password", { token: reset, password: newPassword })).status, 204);
    assert.equal((await post("/auth/reset-password", { token: reset, password: newPassword })).status, 400);
    assert.equal((await get("/auth/me", renewed)).status, 401);
    assert.equal((await post("/auth/login", { email: emails[0], password })).status, 401);
    assert.equal((await post("/auth/login", { email: emails[0], password: newPassword })).status, 200);
  } finally {
    server.close();
    await once(server, "close");
    try { await pool.query("DELETE FROM users WHERE email = ANY($1::text[])", [emails]); }
    finally { await pool.end(); }
  }
});
