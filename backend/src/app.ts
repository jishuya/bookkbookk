import { extname, join } from "node:path";
import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import { createPushRouter, type PushConfig } from "./push.js";
import { createAuthRouter, type AuthConfig } from "./auth.js";
import express, { type ErrorRequestHandler } from "express";

import { createBookkuRouter } from "./bookku.js";
import { ApiError } from "./api-error.js";

export function createApp({ development = false, log = console.info, pool, auth, push, staticDirectory, trustProxy = 0 }: {
  development?: boolean;
  pool?: Pool;
  auth?: AuthConfig;
  push?: PushConfig;
  staticDirectory?: string;
  trustProxy?: number;
  log?: (entry: object) => void;
} = {}) {
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", trustProxy || false);
  app.use((_request, response, next) => {
    response.set({
      "X-Content-Type-Options": "nosniff",
      "X-Frame-Options": "DENY",
      "Referrer-Policy": "same-origin",
    });
    next();
  });

  const api = express.Router();
  api.use((request, response, next) => {
    const requestId = randomUUID();
    response.locals.requestId = requestId;
    response.set({
      "X-Request-ID": requestId,
      "Cache-Control": "no-store",
    });
    response.on("finish", () => log({
      requestId, method: request.method, status: response.statusCode,
    }));
    next();
  });
  if (pool && auth && auth.enabled !== false) api.use("/bookku", createBookkuRouter(pool, auth));
  api.use(express.json({ limit: "32kb" }));
  api.get("/health", (_request, response) => {
    response.json({ status: "ok" });
  });

  api.get("/ready", async (_request, response) => {
    try {
      if (!pool) throw new Error("DB configuration unavailable");
      await pool.query("SELECT 1 FROM users LIMIT 1");
      if (auth?.enabled !== false && auth) {
        await pool.query("SELECT 1 FROM sessions LIMIT 1");
        await pool.query("SELECT manually_completed_on FROM books LIMIT 1");
        await pool.query("SELECT reflection_page FROM reading_records LIMIT 1");
        await pool.query("SELECT 1 FROM email_tokens LIMIT 1");
        if (auth.social && Object.keys(auth.social).length) await pool.query("SELECT 1 FROM social_identities LIMIT 1");
      }
      if (push && auth?.enabled !== false) await pool.query("SELECT 1 FROM push_subscriptions LIMIT 1");
      response.json({ status: "ready" });
    } catch {
      throw new ApiError(503, "DB_UNAVAILABLE", "데이터베이스가 준비되지 않았습니다.");
    }
  });

  api.get("/features", (_request, response) => {
    const enabled = !!pool && !!auth && auth.enabled !== false;
    response.json({ auth: enabled, registration: enabled && auth.registration !== false, push: enabled && !!push });
  });
  if (pool && auth) api.use("/auth", createAuthRouter(pool, auth));
  if (pool && auth && auth.enabled !== false && push) api.use("/push", createPushRouter(pool, auth, push));

  if (development) {
    api.post("/dev/echo", (request, response) => {
      const message: unknown = request.body?.message;
      if (typeof message !== "string" || !message.trim() || message.length > 80) {
        throw new ApiError(400, "INVALID_INPUT", "입력 항목을 확인하세요.", { message: "1~80자로 입력하세요." });
      }
      response.json({ message: message.trim() });
    });
    api.get("/dev/items", (request, response) => {
      const mode = request.query.mode;
      if (mode === "error") throw new Error("Internal sample error");
      const items = mode === "empty" ? [] : ["예제 데이터"];
      if (mode === "delay") {
        const timer = setTimeout(() => response.json(items), 1400);
        response.once("close", () => clearTimeout(timer));
      } else response.json(items);
    });
    api.get("/dev/error", () => { throw new Error("Internal sample error"); });
  }

  api.use(() => { throw new ApiError(404, "API_NOT_FOUND", "요청한 API를 찾을 수 없습니다."); });
  const handleError: ErrorRequestHandler = (error, _request, response, next) => {
    if (response.headersSent) return next(error);
    const requestId: string = response.locals.requestId;
    const fallback = error?.type === "entity.too.large"
      ? new ApiError(413, "BODY_TOO_LARGE", "요청 크기가 제한을 초과했습니다.")
      : error?.type === "entity.parse.failed"
        ? new ApiError(400, "INVALID_JSON", "요청의 JSON 형식을 확인하세요.")
        : error?.code === "42703"
          ? new ApiError(503, "DB_SCHEMA_OUTDATED", "책장 데이터베이스 업데이트가 필요해요.")
          : new ApiError(500, "INTERNAL_ERROR", "요청을 처리하지 못했습니다. 잠시 후 다시 시도하세요.");
    const result = error instanceof ApiError ? error : fallback;
    if (result.status >= 500) log({ requestId, code: result.code, level: "error" });
    response.status(result.status).json({
      error: { code: result.code, message: result.message, fields: result.fields, requestId },
    });
  };
  api.use(handleError);
  app.use("/api", api);

  if (staticDirectory) {
    app.use(express.static(staticDirectory, {
      index: false,
      redirect: false,
      setHeaders(response, file) {
        const immutable = file.startsWith(join(staticDirectory, "assets") + "/");
        response.setHeader("Cache-Control", immutable ? "public, max-age=31536000, immutable" : "no-cache");
      },
    }));
    app.get("/{*path}", (request, response, next) => {
      if (extname(request.path) || /^\/(assets|icons)(\/|$)/.test(request.path) || !request.accepts("html")) {
        next();
        return;
      }
      response.set("Cache-Control", "no-cache").sendFile(join(staticDirectory, "index.html"));
    });
    app.use((_request, response) => { response.status(404).type("text").send("Not found"); });
  }

  return app;
}
