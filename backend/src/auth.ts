import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { Router, type Request, type Response, type RequestHandler } from "express";
import type { Pool, PoolClient } from "pg";
import { accountMail, emailTokenHash, isEmailAddress, localMail, sendmail, type SendMail } from "./mail.js";
import { ApiError } from "./api-error.js";
import { providerNames, socialConfig, socialProviders, socialIdentity, type SocialConfig } from "./social-login.js";

const derive = promisify(scrypt);
const defaultCookieName = "starter_session";
const sessionSeconds = 60 * 60 * 24 * 7;
type User = { id: string; email: string | null; display_name: string; role: "user" | "admin" };
type PasswordUser = User & { password_hash: string | null };
export type AuthConfig = { origin: string; developmentOrigins?: string[]; secure: boolean; enabled?: boolean; registration?: boolean; cookieName?: string; sendMail?: SendMail; social?: SocialConfig };

export function readFlag(name: string, fallback: boolean) {
  const value = process.env[name];
  if (value === undefined) return fallback;
  if (value === "true" || value === "false") return value === "true";
  throw new Error(`${name}은 true 또는 false여야 합니다.`);
}

export function authConfig(): AuthConfig {
  const value = process.env.APP_ORIGIN;
  const secure = process.env.NODE_ENV === "production";
  const enabled = readFlag("AUTH_ENABLED", true);
  const registration = readFlag("REGISTRATION_ENABLED", true);
  const cookieName = process.env.SESSION_COOKIE_NAME ?? defaultCookieName;
  if (!/^[a-z][a-z0-9_-]{1,63}$/.test(cookieName)) throw new Error("SESSION_COOKIE_NAME에 2~64자의 소문자, 숫자, 밑줄 또는 하이픈을 사용하세요.");
  if (!enabled) return { origin: "", secure, enabled, registration: false, cookieName };
  try {
    const origin = new URL(value ?? "");
    if (origin.origin !== value || !["http:", "https:"].includes(origin.protocol) || (secure && origin.protocol !== "https:")) throw new Error();
  } catch {
    throw new Error("APP_ORIGIN에 경로가 없는 HTTP(S) 출처를 설정하세요. 운영에서는 HTTPS가 필요합니다.");
  }
  const mailDirectory = process.env.BOOKKU_MAIL_DIRECTORY;
  const sendmailPath = process.env.BOOKKU_SENDMAIL_PATH;
  if (secure && mailDirectory) throw new Error("운영에서는 BOOKKU_MAIL_DIRECTORY를 비워 주세요.");
  if (sendmailPath && mailDirectory) throw new Error("메일 전송 방식을 하나만 선택하세요.");
  const webPort = Number(process.env.WEB_PORT ?? 5173);
  const localRuntime = process.env.NODE_ENV === "development" || process.env.NODE_ENV === "local";
  const developmentOrigins = localRuntime && Number.isInteger(webPort) && webPort >= 1 && webPort <= 65535
    ? ["localhost", "127.0.0.1"].map((host) => new URL(`http://${host}:${webPort}`).origin)
    : undefined;
  return { origin: value!, developmentOrigins, secure, enabled, registration, cookieName, social: socialConfig(),
    sendMail: sendmailPath ? sendmail(sendmailPath, process.env.BOOKKU_MAIL_FROM ?? "")
      : mailDirectory ? localMail(mailDirectory) : undefined };
}

export async function hashPassword(password: string) {
  const salt = randomBytes(16);
  const hash = await derive(password, salt, 64) as Buffer;
  return `${salt.toString("hex")}:${hash.toString("hex")}`;
}

export async function matchesPassword(password: string, encoded: string) {
  const [salt, hash] = encoded.split(":");
  const valid = !!salt && !!hash && /^[a-f0-9]{32}$/.test(salt) && /^[a-f0-9]{128}$/.test(hash);
  const actual = await derive(password, valid ? Buffer.from(salt, "hex") : Buffer.alloc(16), 64) as Buffer;
  return valid && timingSafeEqual(Buffer.from(hash, "hex"), actual);
}

const tokenHash = (token: string) => createHash("sha256").update(token).digest("hex");

export function sessionHash(request: Request, cookieName = defaultCookieName) {
  const entry = request.headers.cookie?.split(";").map((item) => item.trim()).find((item) => item.startsWith(cookieName + "="));
  const token = entry?.slice(cookieName.length + 1);
  return token && /^[a-f0-9]{64}$/.test(token) ? tokenHash(token) : null;
}

async function replaceSession(db: PoolClient, previousHash: string | null, userId: string,
  session: ReturnType<typeof newSession>, persistent: boolean) {
  await db.query("DELETE FROM push_subscriptions WHERE session_hash = $1 AND user_id <> $2", [previousHash, userId]);
  await db.query("UPDATE push_subscriptions SET session_hash = $2 WHERE session_hash = $1 AND user_id = $3", [previousHash, session.hash, userId]);
  await db.query("DELETE FROM sessions WHERE token_hash = $1", [previousHash]);
  await db.query("INSERT INTO sessions (token_hash, user_id, expires_at, persistent) VALUES ($1, $2, $3, $4)", [session.hash, userId, session.expiresAt, persistent]);
}

function sessionCookie(response: Response, config: AuthConfig, token: string, persistent: boolean) {
  response.cookie(config.cookieName ?? defaultCookieName, token, {
    httpOnly: true, secure: config.secure, sameSite: "lax", path: "/",
    ...(persistent && { maxAge: sessionSeconds * 1000 }),
  });
}

export function newSession() {
  const token = randomBytes(32).toString("hex");
  return { token, hash: tokenHash(token), expiresAt: new Date(Date.now() + sessionSeconds * 1000) };
}

export async function currentUser(pool: Pool, request: Request, cookieName?: string) {
  const hash = sessionHash(request, cookieName);
  if (!hash) return null;
  const result = await pool.query<User>(`SELECT u.id, u.email, u.display_name, u.role
    FROM sessions s JOIN users u ON u.id = s.user_id
    WHERE s.token_hash = $1 AND s.expires_at > now()`, [hash]);
  return result.rows[0] ?? null;
}

export function requireUser(pool: Pool, cookieName?: string): RequestHandler {
  return async (request, response, next) => {
    const user = await currentUser(pool, request, cookieName);
    if (!user) throw new ApiError(401, "AUTH_REQUIRED", "로그인이 필요합니다.");
    response.locals.user = user;
    next();
  };
}

export function requireAdmin(_request: Request, response: Response, next: () => void) {
  if (response.locals.user?.role !== "admin") throw new ApiError(403, "ADMIN_REQUIRED", "관리자 권한이 필요합니다.");
  next();
}

export function originGuard(config: AuthConfig): RequestHandler {
  return (request, _response, next) => {
    const origin = request.get("Origin");
    const allowed = origin && (origin === config.origin || config.developmentOrigins?.includes(origin));
    if (!["GET", "HEAD", "OPTIONS"].includes(request.method) &&
      (!allowed || request.get("X-Starter-Request") !== "1")) {
      throw new ApiError(403, "CSRF_REJECTED", "요청 출처를 확인할 수 없습니다.");
    }
    next();
  };
}

export function rateLimit(maximum: number, intervalMs: number): RequestHandler {
  let windowEnds = 0;
  const counts = new Map<string, number>();
  return (request, response, next) => {
    const now = Date.now();
    if (now >= windowEnds) {
      counts.clear();
      windowEnds = now + intervalMs;
    }
    const key = request.ip ?? "unknown";
    const count = counts.get(key) ?? 0;
    if (count >= maximum || (counts.size >= 10000 && !counts.has(key))) {
      response.set("Retry-After", String(Math.ceil((windowEnds - now) / 1000)));
      throw new ApiError(429, "RATE_LIMITED", "잠시 후 다시 시도하세요.");
    }
    counts.set(key, count + 1);
    next();
  };
}

export function validPassword(value: unknown): value is string {
  return typeof value === "string" && value.length >= 8 && value.length <= 128;
}

export function normalizeEmail(value: unknown) {
  return typeof value === "string" ? value.trim().toLowerCase() : "";
}

export function validateName(value: unknown) {
  return typeof value === "string" && value.trim().length >= 1 && value.trim().length <= 80;
}

export function createAuthRouter(pool: Pool, config: AuthConfig) {
  const auth = Router();
  auth.use((_request, _response, next) => {
    if (config.enabled === false) throw new ApiError(403, "AUTH_DISABLED", "로그인 기능이 꺼져 있습니다.");
    next();
  });
  auth.use(originGuard(config));
  const limit = rateLimit(20, 60_000);

  async function transaction<T>(work: (db: PoolClient) => Promise<T>) {
    const db = await pool.connect();
    try {
      await db.query("BEGIN");
      const result = await work(db);
      await db.query("COMMIT");
      return result;
    } catch (error) {
      await db.query("ROLLBACK");
      throw error;
    } finally {
      db.release();
    }
  }

  const lifetime = 10 * 60_000;
  const cookieOptions = { httpOnly: true, secure: config.secure, sameSite: "lax" as const, path: "/" };

  function returnUrl(value: unknown) {
    if (typeof value === "string" && value.length <= 1000 && /^\/(?![/\\])/.test(value) && !/[\\\s\p{Cc}]/u.test(value)) {
      const url = new URL(value, config.origin);
      if (url.origin === config.origin) return url;
    }
    return new URL("/", config.origin);
  }

  for (const provider of providerNames) {
    const { label, authorize } = socialProviders[provider];
    const credentials = config.social?.[provider];
    const cookieName = `${config.secure ? "__Host-" : ""}bookku_${provider}`;
    const path = `/${provider}`;

    auth.post(path + "/start", limit, (request, response) => {
      if (!credentials) throw new ApiError(503, "SOCIAL_DISABLED", `${label} 로그인 설정을 확인해 주세요.`);
      if (request.get("Origin") !== config.origin) {
        throw new ApiError(403, "SOCIAL_ORIGIN", "앱의 기본 주소에서 소셜 로그인을 시작해 주세요.");
      }
      const state = randomBytes(32).toString("hex");
      const target = returnUrl(request.body?.returnTo);
      const pending = new URLSearchParams({ state, expires: String(Date.now() + lifetime), target: target.href.slice(config.origin.length) });
      const url = new URL(authorize);
      url.search = new URLSearchParams({
        response_type: "code", client_id: credentials.clientId,
        redirect_uri: new URL(`/api/auth${path}/callback`, config.origin).href, state,
      }).toString();
      if (provider === "google") {
        const verifier = randomBytes(32).toString("base64url");
        pending.set("verifier", verifier);
        url.searchParams.set("scope", "openid profile");
        url.searchParams.set("code_challenge", createHash("sha256").update(verifier).digest("base64url"));
        url.searchParams.set("code_challenge_method", "S256");
      }
      response.cookie(cookieName, pending.toString(), { ...cookieOptions, maxAge: lifetime });
      response.json({ url: url.href });
    });

    auth.get(path + "/callback", limit, async (request, response) => {
      response.set("Referrer-Policy", "no-referrer");
      const login = new URL("/login", config.origin);
      const fail = (reason: string) => {
        login.searchParams.set(provider, reason);
        response.redirect(303, login.href);
      };
      if (!credentials) return fail("failed");
      const entry = request.headers.cookie?.split(";").map((item) => item.trim()).find((item) => item.startsWith(cookieName + "="));
      let pending: URLSearchParams;
      try {
        pending = new URLSearchParams(decodeURIComponent(entry?.slice(cookieName.length + 1) ?? ""));
      } catch {
        return fail("expired");
      }
      const { state, code, error } = request.query;
      if (typeof state !== "string" || !/^[a-f0-9]{64}$/.test(state) ||
          state !== pending.get("state") || !(Number(pending.get("expires")) > Date.now())) {
        return fail("expired");
      }
      response.clearCookie(cookieName, cookieOptions);
      if (error === "access_denied") return fail("cancelled");
      if (error || typeof code !== "string" || !code) return fail("failed");

      let identity: Awaited<ReturnType<typeof socialIdentity>>;
      try {
        const redirectUri = new URL(`/api/auth${path}/callback`, config.origin).href;
        identity = await socialIdentity(provider, credentials, redirectUri, code, state, pending.get("verifier") ?? "");
      } catch {
        return fail("failed");
      }

      const { subject, nickname } = identity;
      const session = newSession();
      try {
        await transaction(async (db) => {
          // Serialize first login for the same provider account before creating a user.
          await db.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [`social:${provider}:${subject}`]);
          const result = await db.query<{ id: string }>(`SELECT u.id FROM social_identities i
            JOIN users u ON u.id = i.user_id WHERE i.provider = $1 AND i.subject = $2 FOR UPDATE OF u`, [provider, subject]);
          let user = result.rows[0];
          if (!user) {
            if (config.registration === false) throw new ApiError(403, "REGISTRATION_DISABLED", "공개 회원가입이 꺼져 있습니다.");
            const displayName = nickname && validateName(nickname) ? nickname : `${label} 독자`;
            const created = await db.query<{ id: string }>("INSERT INTO users (display_name) VALUES ($1) RETURNING id", [displayName]);
            user = created.rows[0];
            await db.query("INSERT INTO social_identities (provider, subject, user_id) VALUES ($1, $2, $3)", [provider, subject, user.id]);
          }
          await replaceSession(db, sessionHash(request, config.cookieName), user.id, session, true);
        });
      } catch (error) {
        return fail(error instanceof ApiError && error.code === "REGISTRATION_DISABLED" ? "registration" : "unavailable");
      }
      sessionCookie(response, config, session.token, true);
      response.redirect(303, returnUrl(pending.get("target")).href);
    });
  }

  auth.post("/register", limit, async (request, response) => {
    if (config.registration === false) throw new ApiError(403, "REGISTRATION_DISABLED", "공개 회원가입이 꺼져 있습니다.");
    const email = normalizeEmail(request.body?.email);
    const password: unknown = request.body?.password;
    const name: unknown = request.body?.displayName;
    const fields: Record<string, string> = {};
    if (!isEmailAddress(email)) fields.email = "이메일을 확인하세요.";
    if (!validPassword(password)) fields.password = "비밀번호는 8~128자여야 합니다.";
    if (!validateName(name)) fields.displayName = "표시 이름은 1~80자여야 합니다.";
    if (Object.keys(fields).length) throw new ApiError(400, "INVALID_INPUT", "입력 항목을 확인하세요.", fields);

    const hash = await hashPassword(password as string);
    const send = config.sendMail;
    if (!send && config.secure) throw new ApiError(503, "MAIL_UNAVAILABLE", "회원가입을 잠시 이용할 수 없습니다.");
    const user = await transaction(async (db) => {
      const result = await db.query<User & { email: string }>(`INSERT INTO users (email, display_name, password_hash, email_verified_at)
        VALUES ($1,$2,$3,CASE WHEN $4::boolean THEN NULL ELSE now() END)
        ON CONFLICT (email) DO NOTHING RETURNING id, email, display_name, role`, [email, (name as string).trim(), hash, !!send]);
      if (!result.rowCount) throw new ApiError(409, "EMAIL_UNAVAILABLE", "이 이메일로 가입할 수 없습니다.");
      if (send) await accountMail(db, result.rows[0], "verify", config.origin, send);
      return result.rows[0];
    });
    response.status(201).json({ user, verificationRequired: !!send });
  });

  for (const purpose of ["verify", "reset"] as const) {
    auth.post(purpose === "verify" ? "/resend-verification" : "/forgot-password", limit, async (request, response) => {
      const send = config.sendMail;
      if (!send) throw new ApiError(503, "MAIL_UNAVAILABLE", "이메일 요청을 잠시 이용할 수 없습니다.");
      const email = normalizeEmail(request.body?.email);
      if (isEmailAddress(email)) {
        await transaction(async (db) => {
          const { rows: [user] } = await db.query(`SELECT id, email FROM users
            WHERE email = $1 AND (email_verified_at IS NULL) = $2 FOR UPDATE`, [email, purpose === "verify"]);
          if (user) await accountMail(db, user, purpose, config.origin, send);
        });
      }
      response.status(204).end();
    });
    auth.post(purpose === "verify" ? "/verify-email" : "/reset-password", limit, async (request, response) => {
      const token: unknown = request.body?.token;
      const password: unknown = request.body?.password;
      if (typeof token !== "string" || !/^[a-f0-9]{64}$/.test(token) || (purpose === "reset" && !validPassword(password))) {
        throw new ApiError(400, "INVALID_INPUT", "이메일 링크와 입력 내용을 확인하세요.");
      }
      const passwordHash = purpose === "reset" ? await hashPassword(password as string) : null;
      const hash = emailTokenHash(token);
      await transaction(async (db) => {
        await db.query(`SELECT id FROM users WHERE id =
          (SELECT user_id FROM email_tokens WHERE token_hash = $1 AND purpose = $2) FOR UPDATE`, [hash, purpose]);
        const { rows: [entry] } = await db.query(`DELETE FROM email_tokens
          WHERE token_hash = $1 AND purpose = $2 AND expires_at > now() RETURNING user_id`, [hash, purpose]);
        if (!entry) throw new ApiError(400, "EMAIL_TOKEN_EXPIRED", "이미 사용했거나 만료된 링크예요. 새 이메일을 요청해 주세요.");
        if (purpose === "verify") {
          await db.query("UPDATE users SET email_verified_at = now() WHERE id = $1", [entry.user_id]);
        } else {
          await db.query("UPDATE users SET password_hash = $2 WHERE id = $1", [entry.user_id, passwordHash]);
          await db.query("DELETE FROM push_subscriptions WHERE user_id = $1", [entry.user_id]);
          await db.query("DELETE FROM sessions WHERE user_id = $1", [entry.user_id]);
        }
      });
      response.status(204).end();
    });
  }

  auth.post("/login", limit, async (request, response) => {
    const email = normalizeEmail(request.body?.email);
    const password: unknown = request.body?.password;
    const keepSignedIn: unknown = request.body?.keepSignedIn;
    if (keepSignedIn !== undefined && typeof keepSignedIn !== "boolean") {
      throw new ApiError(400, "INVALID_INPUT", "로그인 유지하기 설정을 확인하세요.");
    }
    const persistent = keepSignedIn !== false;
    if (!email || email.length > 254 || !validPassword(password)) throw new ApiError(400, "INVALID_INPUT", "이메일과 비밀번호를 확인하세요.");
    const result = await pool.query<PasswordUser & { email_verified_at: Date | null }>(
      "SELECT id, email, display_name, role, password_hash, email_verified_at FROM users WHERE email = $1", [email],
    );
    const row = result.rows[0];
    if (!await matchesPassword(password, row?.password_hash ?? "") || !row) {
      throw new ApiError(401, "INVALID_CREDENTIALS", "이메일 또는 비밀번호가 올바르지 않습니다.");
    }
    const { password_hash, email_verified_at, ...user } = row;
    if (!email_verified_at) throw new ApiError(403, "EMAIL_NOT_VERIFIED", "이메일을 먼저 확인해 주세요.");
    const session = newSession();
    await transaction(async (client) => {
      const latest = await client.query("SELECT id FROM users WHERE id = $1 AND password_hash = $2 FOR UPDATE", [user.id, password_hash]);
      if (!latest.rowCount) throw new ApiError(401, "INVALID_CREDENTIALS", "다시 로그인하세요.");
      await replaceSession(client, sessionHash(request, config.cookieName), user.id, session, persistent);
    });
    sessionCookie(response, config, session.token, persistent);
    response.json({ user });
  });

  auth.post("/logout", async (request, response) => {
    const hash = sessionHash(request, config.cookieName);
    await pool.query(`WITH removed AS (DELETE FROM sessions WHERE token_hash = $1)
      DELETE FROM push_subscriptions WHERE session_hash = $1`, [hash]);
    response.clearCookie(config.cookieName ?? defaultCookieName, { path: "/", httpOnly: true, secure: config.secure, sameSite: "lax" });
    response.status(204).end();
  });
  auth.get("/me", requireUser(pool, config.cookieName), (_request, response) => { response.json({ user: response.locals.user }); });
  auth.post("/profile", requireUser(pool, config.cookieName), async (request, response) => {
    const name: unknown = request.body?.displayName;
    if (typeof name !== "string" || !validateName(name)) {
      throw new ApiError(400, "INVALID_INPUT", "입력 항목을 확인하세요.", { displayName: "표시 이름은 1~80자여야 합니다." });
    }
    const result = await pool.query<User>(`UPDATE users SET display_name = $1
      WHERE id = $2 RETURNING id, email, display_name, role`, [name.trim(), response.locals.user.id]);
    response.json({ user: result.rows[0] });
  });

  auth.post("/password", limit, requireUser(pool, config.cookieName), async (request, response) => {
    const current: unknown = request.body?.currentPassword;
    const replacement: unknown = request.body?.newPassword;
    if (!validPassword(current)) {
      throw new ApiError(400, "INVALID_INPUT", "현재 비밀번호를 확인해 주세요.");
    }
    if (!validPassword(replacement) || !/[0-9]/.test(replacement) || !/[\p{P}\p{S}]/u.test(replacement)) {
      throw new ApiError(400, "INVALID_INPUT", "새 비밀번호는 숫자와 특수문자를 포함한 8~128자여야 합니다.");
    }
    const userId: string = response.locals.user.id;
    const existing = await pool.query<{ password_hash: string | null }>("SELECT password_hash FROM users WHERE id = $1", [userId]);
    if (existing.rows[0]?.password_hash === null) {
      throw new ApiError(400, "PASSWORD_UNAVAILABLE", "소셜 계정은 해당 로그인 서비스에서 비밀번호를 관리해 주세요.");
    }
    const oldHash = existing.rows[0]?.password_hash ?? "";
    if (!await matchesPassword(current, oldHash)) throw new ApiError(400, "PASSWORD_MISMATCH", "현재 비밀번호가 올바르지 않습니다.");
    const newHash = await hashPassword(replacement);
    const session = newSession();
    const client = await pool.connect();
    let persistent: boolean;
    try {
      await client.query("BEGIN");
      const update = await client.query<{ persistent: boolean }>(`UPDATE users SET password_hash = $1
        FROM sessions s
        WHERE users.id = $2 AND users.password_hash = $3 AND s.user_id = users.id
          AND s.token_hash = $4 AND s.expires_at > now()
        RETURNING s.persistent`,
        [newHash, userId, oldHash, sessionHash(request, config.cookieName)]);
      if (!update.rowCount) throw new ApiError(401, "AUTH_REQUIRED", "다시 로그인하세요.");
      persistent = update.rows[0].persistent;
      await client.query("DELETE FROM push_subscriptions WHERE user_id = $1", [userId]);
      await client.query("DELETE FROM sessions WHERE user_id = $1", [userId]);
      await client.query("INSERT INTO sessions (token_hash, user_id, expires_at, persistent) VALUES ($1, $2, $3, $4)", [session.hash, userId, session.expiresAt, persistent]);
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
    sessionCookie(response, config, session.token, persistent);
    response.status(204).end();
  });

  auth.get("/admin", requireUser(pool, config.cookieName), requireAdmin, (_request, response) => {
    response.json({ access: "admin" });
  });
  return auth;
}
