import { createECDH } from "node:crypto";
import { Router } from "express";
import type { Pool } from "pg";
import { sendNotification } from "web-push";
import { ApiError } from "./api-error.js";
import { originGuard, rateLimit, readFlag, requireAdmin, requireUser, sessionHash, type AuthConfig } from "./auth.js";

type Subscription = { endpoint: string; keys: { p256dh: string; auth: string } };
type Payload = { title: string; body: string; path: string };
export type PushConfig = { publicKey: string; send: (subscription: Subscription, payload: Payload) => Promise<unknown> };

const appPaths = new Set(["/", "/samples", "/samples/details", "/settings", "/account", "/record", "/books", "/journal", "/decorate"]);

function key(value: unknown, length: number): value is string {
  if (typeof value !== "string" || !/^[a-zA-Z0-9_-]+$/.test(value)) return false;
  const decoded = Buffer.from(value, "base64url");
  return decoded.length === length && decoded.toString("base64url") === value;
}

export function configurePush(auth: AuthConfig): PushConfig | undefined {
  if (!readFlag("PUSH_ENABLED", false)) return undefined;
  if (auth.enabled === false) throw new Error("푸시를 사용하려면 AUTH_ENABLED=true가 필요합니다.");
  const subject = process.env.VAPID_SUBJECT;
  const publicKey = process.env.VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  if (!subject || !/^mailto:[^\s@]+@[^\s@]+\.[^\s@]+$/i.test(subject) || !key(publicKey, 65) || !key(privateKey, 32)) {
    throw new Error("VAPID_SUBJECT에 연락용 mailto 주소를 지정하고 VAPID 키 쌍을 설정하세요.");
  }
  try {
    const ecdh = createECDH("prime256v1");
    ecdh.setPrivateKey(Buffer.from(privateKey, "base64url"));
    if (ecdh.getPublicKey().toString("base64url") !== publicKey) throw new Error();
  } catch { throw new Error("VAPID 공개키와 비공개키가 일치해야 합니다."); }
  return {
    publicKey,
    send: (subscription, payload) => sendNotification(subscription, JSON.stringify(payload), {
      vapidDetails: { subject, publicKey, privateKey }, TTL: 60, timeout: 8000,
    }),
  };
}

function validateEndpoint(input: unknown) {
  if (typeof input !== "string" || input.length > 2048) throw new ApiError(400, "INVALID_PUSH_ENDPOINT", "구독 주소를 확인하세요.");
  try {
    const url = new URL(input);
    const host = url.hostname;
    // Restrict network destinations to known push services.
    const allowed = host === "fcm.googleapis.com" || host === "updates.push.services.mozilla.com" ||
      host === "web.push.apple.com" || host.endsWith(".push.apple.com") ||
      host.endsWith(".notify.windows.com");
    if (!allowed || url.protocol !== "https:" || url.port || url.username || url.password || url.hash || url.pathname === "/") throw new Error();
    return url.href;
  } catch {
    throw new ApiError(400, "INVALID_PUSH_ENDPOINT", "지원하는 브라우저 푸시 서비스의 구독 주소를 사용하세요.");
  }
}

function validatePayload(input: Record<string, unknown>): Payload {
  const { title, body, path } = input;
  if (typeof title !== "string" || !title.trim() || title.length > 60 ||
      typeof body !== "string" || !body.trim() || body.length > 180 ||
      typeof path !== "string" || !appPaths.has(path)) {
    throw new ApiError(400, "INVALID_PUSH_MESSAGE", "제목, 본문과 앱 내부 이동 경로를 확인하세요.");
  }
  return { title: title.trim(), body: body.trim(), path };
}

export function createPushRouter(pool: Pool, auth: AuthConfig, config: PushConfig) {
  const push = Router();
  push.use(originGuard(auth), requireUser(pool, auth.cookieName));

  push.get("/public-key", (_request, response) => { response.json({ publicKey: config.publicKey }); });
  push.post("/status", async (request, response) => {
    const endpoint = validateEndpoint(request.body?.endpoint);
    const result = await pool.query(`SELECT 1 FROM push_subscriptions s
      JOIN sessions a ON a.token_hash = s.session_hash
      WHERE s.endpoint = $1 AND s.user_id = $2 AND s.session_hash = $3 AND a.expires_at > now()
      AND (s.expires_at IS NULL OR s.expires_at > now())`,
      [endpoint, response.locals.user.id, sessionHash(request, auth.cookieName)]);
    response.json({ registered: !!result.rowCount });
  });
  push.post("/subscribe", rateLimit(30, 60_000), async (request, response) => {
    const endpoint = validateEndpoint(request.body?.endpoint);
    const p256dh: unknown = request.body?.keys?.p256dh;
    const secret: unknown = request.body?.keys?.auth;
    if (!key(p256dh, 65) || !key(secret, 16) || Buffer.from(p256dh, "base64url")[0] !== 4) {
      throw new ApiError(400, "INVALID_PUSH_KEYS", "브라우저 구독 키를 확인하세요.");
    }
    const raw: unknown = request.body?.expirationTime;
    if (raw != null && (typeof raw !== "number" || !Number.isFinite(raw) || raw <= Date.now() || raw > 8.64e15)) {
      throw new ApiError(400, "INVALID_PUSH_EXPIRATION", "브라우저에서 다시 구독하세요.");
    }
    const userId: string = response.locals.user.id;
    const hash = sessionHash(request, auth.cookieName);
    const result = await pool.query(`INSERT INTO push_subscriptions (endpoint, user_id, session_hash, p256dh, auth_key, expires_at)
      SELECT $1, user_id, token_hash, $4, $5, $6 FROM sessions WHERE token_hash = $3 AND user_id = $2 AND expires_at > now()
      ON CONFLICT (endpoint) DO UPDATE SET session_hash = excluded.session_hash, p256dh = excluded.p256dh,
        auth_key = excluded.auth_key, expires_at = excluded.expires_at
      WHERE push_subscriptions.user_id = excluded.user_id
      RETURNING endpoint`, [endpoint, userId, hash, p256dh, secret, raw == null ? null : new Date(raw)]);
    if (!result.rowCount) throw new ApiError(409, "PUSH_OWNERSHIP", "기존 연결을 해제한 뒤 이 브라우저를 다시 등록하세요.");
    response.status(204).end();
  });
  push.post("/unsubscribe", async (request, response) => {
    await pool.query("DELETE FROM push_subscriptions WHERE endpoint = $1 AND user_id = $2",
      [validateEndpoint(request.body?.endpoint), response.locals.user.id]);
    response.status(204).end();
  });
  push.post("/test", requireAdmin, rateLimit(3, 60_000), async (request, response) => {
    const endpoint = validateEndpoint(request.body?.endpoint);
    const payload = validatePayload(request.body ?? {});
    const hash = sessionHash(request, auth.cookieName);
    const userId: string = response.locals.user.id;
    const result = await pool.query<{ p256dh: string; auth_key: string }>(`SELECT s.p256dh, s.auth_key FROM push_subscriptions s
      JOIN sessions a ON a.token_hash = s.session_hash
      WHERE s.endpoint = $1 AND s.user_id = $2 AND s.session_hash = $3 AND a.expires_at > now()
      AND (s.expires_at IS NULL OR s.expires_at > now())`, [endpoint, userId, hash]);
    const record = result.rows[0];
    if (!record) throw new ApiError(404, "PUSH_NOT_FOUND", "이 브라우저의 구독을 먼저 등록하세요.");
    try {
      await config.send({ endpoint, keys: { p256dh: record.p256dh, auth: record.auth_key } }, payload);
      response.status(204).end();
    } catch (cause) {
      const statusCode = (cause as { statusCode?: number })?.statusCode;
      if (statusCode === 404 || statusCode === 410) {
        await pool.query("DELETE FROM push_subscriptions WHERE endpoint = $1 AND user_id = $2 AND session_hash = $3 AND p256dh = $4 AND auth_key = $5",
          [endpoint, userId, hash, record.p256dh, record.auth_key]);
        throw new ApiError(410, "PUSH_EXPIRED", "만료된 구독을 제거했습니다. 다시 등록하세요.");
      }
      throw new ApiError(502, "PUSH_UNAVAILABLE", "알림 서비스에 연결하지 못했습니다.");
    }
  });
  return push;
}
