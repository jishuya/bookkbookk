import { readdir, writeFile } from "node:fs/promises";
import { normalizeEmail } from "./auth.js";
import { createPool, databaseUrl } from "./db.js";
import { migrate, migrationDirectory } from "./migrations.js";
import { seedSampleBooks } from "./sample-books.js";

const [command, argument] = process.argv.slice(2);
if (command === "create") {
  if (!argument || !/^[a-z][a-z0-9_]+$/.test(argument)) {
    throw new Error("마이그레이션 이름은 영문 소문자로 시작하고 소문자, 숫자, 밑줄을 사용하세요.");
  }
  const files = await readdir(migrationDirectory);
  const version = 1 + Math.max(0, ...files.filter((name) => /^\d{4}_/.test(name)).map((name) => Number(name.slice(0, 4))));
  if (version > 9999) throw new Error("마이그레이션 번호 범위를 초과했습니다.");
  const file = `${String(version).padStart(4, "0")}_${argument}.sql`;
  await writeFile(new URL(file, migrationDirectory), "-- Add SQL statements here.\n", { flag: "wx" });
  console.log(file);
} else if (["migrate", "migrate-test", "seed", "expire-sessions", "promote-admin", "expire-push"].includes(command)) {
  if (command === "seed" && process.env.NODE_ENV === "production") throw new Error("시드 명령은 개발 환경 전용입니다.");
  if (command === "seed" && !["localhost", "127.0.0.1", "[::1]"].includes(new URL(databaseUrl()).hostname)) {
    throw new Error("시드 명령은 로컬 DB에서만 실행할 수 있습니다.");
  }
  const pool = createPool(command === "migrate-test");
  try {
    if (command === "seed") {
      const result = await pool.query("SELECT current_database() AS name");
      if (result.rows[0].name !== "bookkbookk") throw new Error("bookkbookk DB에서만 시드를 실행할 수 있습니다.");
      const email = normalizeEmail(argument);
      if (argument !== undefined && !email) throw new Error("샘플 책을 추가할 기존 계정의 이메일을 확인하세요.");
      await seedSampleBooks(pool, email || undefined);
    } else if (command === "promote-admin") {
      const email = normalizeEmail(argument);
      if (!email) throw new Error("관리자로 지정할 기존 사용자의 이메일을 입력하세요.");
      const result = await pool.query("UPDATE users SET role = 'admin' WHERE email = $1", [email]);
      if (!result.rowCount) throw new Error("일치하는 사용자를 찾지 못했습니다.");
      console.log("관리자 권한을 적용했습니다.");
    } else if (command === "expire-push") {
      const result = await pool.query(`DELETE FROM push_subscriptions WHERE expires_at <= now()`);
      console.log(`만료 구독 ${result.rowCount}개 삭제`);
    } else if (command === "expire-sessions") {
      const result = await pool.query("DELETE FROM sessions WHERE expires_at <= now()");
      console.log(`만료 세션 ${result.rowCount}개 삭제`);
    } else await migrate(pool);
  } finally {
    await pool.end();
  }
} else throw new Error("지원하지 않는 데이터베이스 명령입니다.");
