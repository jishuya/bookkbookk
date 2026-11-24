import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { Pool } from "pg";

function backendDatabaseUrl() {
  let settings: ReturnType<typeof parseEnv>;
  try {
    settings = parseEnv(readFileSync(new URL("../.env", import.meta.url), "utf8"));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw error;
  }
  if (settings.DATABASE_URL) return settings.DATABASE_URL;
  const { PGHOST, PGPORT = "5432", PGUSER, PGPASSWORD, PGDATABASE } = settings;
  if (!PGHOST || !PGUSER || !PGDATABASE) return undefined;
  const host = PGHOST.includes(":") && !PGHOST.startsWith("[") ? `[${PGHOST}]` : PGHOST;
  const url = new URL("postgresql://localhost");
  url.hostname = host;
  url.port = PGPORT;
  if (url.hostname !== host || url.port !== PGPORT) throw new Error("backend/.env의 PGHOST와 PGPORT를 확인하세요.");
  url.username = PGUSER;
  url.password = PGPASSWORD ?? "";
  url.pathname = "/" + encodeURIComponent(PGDATABASE);
  return url.href;
}

export function databaseUrl(test = false): string {
  const name = test ? "TEST_DATABASE_URL" : "DATABASE_URL";
  const raw = process.env[name] || (test ? undefined : backendDatabaseUrl());
  let url: URL;
  try {
    url = new URL(raw ?? "");
  } catch {
    throw new Error(`${name}에 PostgreSQL 연결 URL을 설정하세요.`);
  }
  if (!raw || !["postgres:", "postgresql:"].includes(url.protocol) || !url.hostname || !url.username || url.pathname.length < 2) {
    throw new Error(`${name}에 사용자, 호스트, 데이터베이스를 포함한 PostgreSQL URL을 설정하세요.`);
  }
  if (!test && process.env.NODE_ENV === "production" && (
    !url.password || ["local-development-only", "local-test-only", "password", "changeme"].includes(decodeURIComponent(url.password))
  )) throw new Error("운영 DATABASE_URL에는 새 DB 자격 증명을 설정하세요.");
  let matchesPrimary = false;
  if (test) {
    const primaryUrl = process.env.DATABASE_URL || backendDatabaseUrl();
    try {
      const primary = new URL(primaryUrl ?? "");
      const local = (host: string) => ["127.0.0.1", "localhost", "[::1]"].includes(host) ? "loopback" : host;
      matchesPrimary = local(primary.hostname) === local(url.hostname) &&
        (primary.port || "5432") === (url.port || "5432") && decodeURIComponent(primary.pathname) === url.pathname;
    } catch { /* Invalid primary DSNs are rejected when starting the server. */ }
  }
  if (test && (
    url.pathname !== "/starter_test" || url.search !== "" ||
    !["127.0.0.1", "localhost", "[::1]"].includes(url.hostname) || matchesPrimary
  )) throw new Error("테스트는 별도 로컬 starter_test 데이터베이스를 사용해야 합니다.");
  return raw;
}

export function createPool(test = false) {
  const pool = new Pool({ connectionString: databaseUrl(test), connectionTimeoutMillis: 3000, statement_timeout: 10000 });
  pool.on("error", () => console.error("유휴 DB 연결이 끊겼습니다."));
  return pool;
}
