import { accessSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { configurePush } from "./push.js";
import { authConfig, readFlag } from "./auth.js";
import { createPool } from "./db.js";
import { createApp } from "./app.js";
import { deliverReminders } from "./reminders.js";
import { parseApiPort } from "./config.js";

const port = parseApiPort(process.env.API_PORT);
const auth = authConfig();
const push = configurePush(auth);
const remindersEnabled = readFlag("PUSH_REMINDERS_ENABLED", false);
const production = process.env.NODE_ENV === "production";
const staticPath = new URL("../../frontend/dist/", import.meta.url);
const trustProxy = Number(process.env.TRUST_PROXY_HOPS ?? 0);
if (!Number.isInteger(trustProxy) || trustProxy < 0 || trustProxy > 5) {
  throw new Error("TRUST_PROXY_HOPS는 0~5 사이의 정수여야 합니다.");
}
if (production) {
  try { accessSync(new URL("index.html", staticPath)); }
  catch { throw new Error("프론트 빌드가 필요합니다. 루트에서 npm run build를 실행하세요."); }
}
const pool = createPool();
const app = createApp({
  development: process.env.NODE_ENV === "development",
  pool, auth, push, trustProxy,
  staticDirectory: production ? fileURLToPath(staticPath) : undefined,
});

const server = app.listen(port, "127.0.0.1", (error) => {
  if (error) {
    console.error(`API 서버를 시작할 수 없습니다 (포트 ${port}).`, error.message);
    process.exitCode = 1;
    return;
  }

  console.log(`API: http://127.0.0.1:${port}`);
});

let remindersRunning: Promise<unknown> | undefined;
const reminders = push && remindersEnabled ? setInterval(() => {
  if (remindersRunning) return;
  remindersRunning = deliverReminders(pool, push.send)
    .then(({ failed }) => { if (failed) console.error("독서 알림 발송 실패", { failed }); })
    .catch(() => { console.error("독서 알림 작업을 완료하지 못했습니다."); })
    .finally(() => { remindersRunning = undefined; });
}, 15 * 60 * 1000) : undefined;
reminders?.unref();

function shutdown() {
  clearInterval(reminders);
  const timeout = setTimeout(() => server.closeAllConnections(), 5000);
  const deadline = setTimeout(() => process.exit(1), 15000);
  deadline.unref();
  timeout.unref();
  server.close(() => {
    clearTimeout(timeout);
    void Promise.resolve(remindersRunning).finally(() => pool.end()).finally(() => clearTimeout(deadline));
  });
}

process.once("SIGTERM", shutdown);
process.once("SIGINT", shutdown);
