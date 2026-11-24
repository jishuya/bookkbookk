import { spawn } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import type { PoolClient } from "pg";

export type MailMessage = { to: string; subject: string; link: string };
export type SendMail = (message: MailMessage) => Promise<void>;

export function localMail(directory: string): SendMail {
  const folder = resolve(directory);
  return async (message) => {
    await mkdir(folder, { recursive: true, mode: 0o700 });
    await writeFile(join(folder, Date.now() + "-" + randomBytes(8).toString("hex") + ".json"), JSON.stringify(message, null, 2),
      { mode: 0o600, flag: "wx" });
  };
}

export function isEmailAddress(value: string) {
  return value.length <= 254 && /^[A-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Z0-9](?:[A-Z0-9-]*[A-Z0-9])?(?:\.[A-Z0-9](?:[A-Z0-9-]*[A-Z0-9])?)+$/i.test(value);
}

export function sendmail(path: string, from: string): SendMail {
  if (!path.startsWith("/") || !isEmailAddress(from)) {
    throw new Error("메일 전송 프로그램의 절대 경로와 발신 주소가 필요합니다.");
  }
  return ({ to, subject, link }) => new Promise<void>((resolve, reject) => {
    const child = spawn(path, ["-i", "-t"], { stdio: ["pipe", "ignore", "ignore"], timeout: 8000 });
    child.once("error", reject);
    child.once("close", (code) => code === 0 ? resolve() : reject(new Error("메일 큐에 메시지를 추가하지 못했습니다.")));
    child.stdin.once("error", reject);
    const encoded = Buffer.from(subject).toString("base64");
    child.stdin.end([
      `From: ${from}`, `To: ${to}`, `Subject: =?UTF-8?B?${encoded}?=`,
      "MIME-Version: 1.0", "Content-Type: text/plain; charset=UTF-8", "", subject, link, "",
    ].join("\r\n"));
  });
}

export const emailTokenHash = (token: string) => createHash("sha256").update(token).digest("hex");

export async function accountMail(db: PoolClient, user: { id: string; email: string }, purpose: "verify" | "reset", origin: string, send: SendMail) {
  const token = randomBytes(32).toString("hex");
  const hours = purpose === "verify" ? 24 : 1;
  await db.query(`INSERT INTO email_tokens (token_hash, user_id, purpose, expires_at)
    VALUES ($1,$2,$3,now() + $4 * interval '1 hour')
    ON CONFLICT (user_id, purpose) DO UPDATE SET token_hash=excluded.token_hash, expires_at=excluded.expires_at`,
    [emailTokenHash(token), user.id, purpose, hours]);
  const url = new URL(purpose === "verify" ? "/verify-email" : "/reset-password", origin);
  url.hash = new URLSearchParams({ token }).toString();
  await send({ to: user.email, subject: purpose === "verify" ? "북끄북끄 이메일 확인" : "북끄북끄 비밀번호 재설정", link: url.href });
}
