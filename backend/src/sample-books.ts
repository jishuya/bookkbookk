import { createHash, randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import type { Pool } from "pg";
import { hashPassword } from "./auth.js";
import { decodeBookkuImage } from "./bookku-images.js";

const demoEmail = "books-demo@example.invalid";
const books = [
  { key: "meadow", title: "달빛 토끼와 파란 꽃", author: "서하늬", pages: 32 },
  { key: "forest", title: "여우의 숲속 우체국", author: "윤단비", pages: 48 },
  { key: "space", title: "토성까지 한 정거장", author: "문새봄", pages: 64 },
  { key: "dinosaur", title: "비 오는 날의 공룡", author: "한초록", pages: 36 },
  { key: "ocean", title: "아기 고래의 병편지", author: "임여울", pages: 40 },
  { key: "moon", title: "부엉이의 달빛 도서관", author: "오별하", pages: 56 },
] as const;

export async function seedSampleBooks(pool: Pool, targetEmail?: string) {
  const email = targetEmail ?? demoEmail;
  const password = targetEmail === undefined ? randomBytes(12).toString("base64url") : undefined;
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const created = password && await client.query(
      `INSERT INTO users (email, display_name, password_hash, email_verified_at)
       VALUES ($1, '샘플 책장', $2, now()) ON CONFLICT (email) DO NOTHING`,
      [email, await hashPassword(password)],
    );
    const { rows: [owner] } = await client.query<{ id: string }>(
      "SELECT id FROM users WHERE email = $1 FOR UPDATE", [email],
    );
    if (!owner) throw new Error("샘플 책을 추가할 계정을 찾지 못했습니다.");
    let added = 0;
    for (const [index, book] of books.entries()) {
      const digest = createHash("sha256").update(`bookku-sample:${owner.id}:${book.key}`).digest("hex");
      const bookId = email === demoEmail
        ? `dbc7c000-5591-4ee8-a68f-${String(index + 1).padStart(12, "0")}`
        : `${digest.slice(0, 8)}-${digest.slice(8, 12)}-8${digest.slice(13, 16)}-a${digest.slice(17, 20)}-${digest.slice(20, 32)}`;
      const existing = await client.query("SELECT 1 FROM books WHERE id = $1 AND user_id = $2", [bookId, owner.id]);
      if (existing.rowCount) continue;
      const source = await readFile(new URL(`../seed-covers/${book.key}.jpg`, import.meta.url));
      const { mime, bytes } = decodeBookkuImage(`data:image/jpeg;base64,${source.toString("base64")}`);
      const { rows: [cover] } = await client.query<{ id: string }>(
        "INSERT INTO images (user_id, mime, bytes) VALUES ($1, $2, $3) RETURNING id", [owner.id, mime, bytes],
      );
      await client.query(
        "INSERT INTO books (id, user_id, title, author, total_pages, cover_id) VALUES ($1, $2, $3, $4, $5, $6)",
        [bookId, owner.id, book.title, book.author, book.pages, cover.id],
      );
      added++;
    }
    await client.query("COMMIT");
    console.log(`${email} 계정에 샘플 책 ${added}권을 추가했습니다.`);
    if (created && created.rowCount) console.log(`샘플 계정 비밀번호: ${password}`);
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
