import express, { Router } from "express";
import type { Pool, PoolClient } from "pg";
import { decodeBookkuImage } from "./bookku-images.js";
import { bookCoverUrl, getBookDetails, isbn13, libraryCoverUrl, searchBooks } from "./book-search.js";
import { ApiError } from "./api-error.js";
import { originGuard, requireUser, type AuthConfig } from "./auth.js";

type Queryable = Pool | PoolClient;
const defaultFurnitureIds = [
  "shelf-basic", "sofa-basic", "table-basic", "wall-basic", "rug-basic",
  "decor-basic", "awning-basic", "signboard-basic", "floor-basic",
];
const validId = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const moods = ["", "기뻐요", "신나요", "궁금해요", "슬퍼요", "몽글해요", "화나요", "감동이예요", "무서워요"];

function invalid(message: string): never {
  throw new ApiError(400, "INVALID_INPUT", message);
}

function missing(): never {
  throw new ApiError(404, "NOT_FOUND", "요청한 항목을 찾을 수 없습니다.");
}

function id(value: unknown) {
  if (typeof value !== "string" || !validId.test(value)) invalid("항목 주소가 올바르지 않습니다.");
  return value;
}

function string(value: unknown, max: number, required = false) {
  if (typeof value !== "string" || value.includes("\0") || value.trim().length > max || (required && !value.trim())) invalid("입력한 내용을 확인해 주세요.");
  return value.trim();
}

function integer(value: unknown, min: number, max: number) {
  if (typeof value !== "number" || !Number.isInteger(value) || value < min || value > max) invalid("쪽수를 확인해 주세요.");
  return value;
}

function bookRating(value: unknown) {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0 || value > 5) {
    invalid("별점은 0부터 5 사이의 정수로 선택해 주세요.");
  }
  return value;
}

function readingDate(value: unknown) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith("0000")) {
    invalid("독서 날짜를 확인해 주세요.");
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) invalid("독서 날짜를 확인해 주세요.");
  return value;
}

async function transaction<T>(pool: Pool, owner: string, work: (db: PoolClient) => Promise<T>) {
  const db = await pool.connect();
  try {
    await db.query("BEGIN");
    await db.query("SELECT id FROM users WHERE id = $1 FOR UPDATE", [owner]);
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

async function attach(db: Queryable, owner: string, attachment: unknown) {
  if (attachment == null || attachment === "") return null;
  if (typeof attachment !== "string") invalid("PNG 또는 JPEG 이미지를 사용해 주세요.");
  const { mime, bytes } = decodeBookkuImage(attachment);
  const result = await db.query("INSERT INTO images (user_id, mime, bytes) VALUES ($1, $2, $3) RETURNING id", [owner, mime, bytes]);
  return result.rows[0].id as string;
}

const maximumRecordPhotos = 5;
const recordPhotoIds = `array_remove(ARRAY[r.photo_id], NULL) || ARRAY(
  SELECT image_id FROM reading_record_photos WHERE record_id = r.id ORDER BY position)`;

const growthTargets = [[0, 0], [3, 1], [7, 3], [15, 6], [30, 12], [60, 24]];
const hasReflection = "(text <> '' OR quote <> '' OR drawing_id IS NOT NULL OR photo_id IS NOT NULL)";
const readingDay = "(created_at AT TIME ZONE 'Asia/Seoul')::date";

async function growth(db: Queryable, owner: string, readDays: number) {
  const { rows: [row] } = await db.query(`SELECT
    (SELECT count(DISTINCT ${readingDay})::int FROM reading_records
      WHERE user_id = $1 AND ${hasReflection}) AS "reflectionDays",
    COALESCE((SELECT stage FROM reading_growth WHERE user_id = $1), 0) AS stage`, [owner]);
  const stage = growthTargets.reduce((highest, [read, reflect], index) =>
    readDays >= read && row.reflectionDays >= reflect ? Math.max(highest, index) : highest, row.stage);
  return { stage, reflectionDays: row.reflectionDays };
}

async function balance(db: Queryable, owner: string) {
  const { rows: [row] } = await db.query<{ coins: number; earnedDays: number }>(`
    SELECT (COALESCE(sum(coins), 0)
      + COALESCE((SELECT sum(coins) FROM reading_coin_rewards WHERE user_id = $1), 0)
      - COALESCE((SELECT sum(paid) FROM inventory WHERE user_id = $1), 0))::int AS coins,
      count(*)::int AS "earnedDays"
    FROM attendance_rewards WHERE user_id = $1`, [owner]);
  return row;
}

export function createBookkuRouter(pool: Pool, auth: AuthConfig) {
  const router = Router();
  router.use(originGuard(auth), requireUser(pool, auth.cookieName), express.json({ limit: "6mb" }));

  router.post("/visit", async (_request, response) => {
    await pool.query(`INSERT INTO visits (user_id) VALUES ($1)
      ON CONFLICT (user_id) DO UPDATE SET last_visit = clock_timestamp(), cycle =
        CASE WHEN visits.last_visit < clock_timestamp() - interval '72 hours'
          THEN gen_random_uuid() ELSE visits.cycle END
      WHERE visits.last_visit < clock_timestamp() - interval '1 minute'`, [response.locals.user.id]);
    response.status(204).end();
  });

  router.get("/", async (_request, response) => {
    const owner = response.locals.user.id;
    const client = await pool.connect();
    try {
      await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
      const books = await client.query(`SELECT b.id, title, author, publisher, total_pages, cover_id, cover_url, isbn, favorite, featured_slot, featured_reason, created_at,
        reading_started_on::text, reading_ended_on::text, manually_completed_on::text, story_recommendation, story_ribbon, rating,
        COALESCE((SELECT max(last_page) FROM reading_records WHERE book_id = b.id), 0)::int AS current_page
        FROM books b WHERE user_id = $1 ORDER BY created_at DESC, id`, [owner]);
      const records = await client.query(`SELECT r.id, r.book_id, (r.created_at AT TIME ZONE 'Asia/Seoul')::date::text AS day, r.last_page, r.reflection_page, r.text, r.quote, r.mood, r.drawing_id, r.photo_id, ${recordPhotoIds} AS photo_ids,
        COALESCE(p.pages_read, 0)::int AS pages_read FROM reading_records r
        LEFT JOIN reading_record_progress p ON p.id = r.id WHERE r.user_id = $1 ORDER BY r.created_at DESC, r.id DESC`, [owner]);
      const furniture = await client.query(`SELECT f.*, (f.id = ANY($2::text[]) OR i.item_id IS NOT NULL) AS owned
        FROM furniture f LEFT JOIN inventory i ON i.item_id = f.id AND i.user_id = $1 ORDER BY price, id`, [owner, defaultFurnitureIds]);
      const room = await client.query("SELECT category, item_id, x, y, visible, scale FROM room WHERE user_id = $1", [owner]);
      const rewards = await balance(client, owner);
      const readingGrowth = await growth(client, owner, rewards.earnedDays);
      const { rows: coinHistory } = await client.query(`SELECT day::text, 'attendance' AS kind, coins
        FROM attendance_rewards WHERE user_id = $1
        UNION ALL SELECT day::text, kind, coins FROM reading_coin_rewards WHERE user_id = $1
        ORDER BY day DESC, kind`, [owner]);
      const attendance = await client.query<{ day: string }>(
        "SELECT day::text AS day FROM attendance_rewards WHERE user_id = $1 ORDER BY day", [owner]);
      await client.query("COMMIT");
      response.json({ books: books.rows.map((book) => ({ ...book, cover_url: libraryCoverUrl(book.cover_url) })),
        records: records.rows, furniture: furniture.rows,
        room: Object.fromEntries(room.rows.filter(({ visible }) => visible).map(({ category, item_id }) => [category, item_id])),
        roomHidden: room.rows.filter(({ visible }) => !visible).map(({ category }) => category),
        roomPositions: Object.fromEntries(room.rows.map(({ category, x, y, scale }) =>
          [category, { x, y, ...(scale === 1 ? {} : { scale }) }])),
        attendanceDays: attendance.rows.map(({ day }) => day), growth: readingGrowth, coinHistory, ...rewards });
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  });

  router.get("/images/:id", async (request, response) => {
    const { rows: [image] } = await pool.query("SELECT mime, bytes FROM images WHERE id = $1 AND user_id = $2", [id(request.params.id), response.locals.user.id]);
    if (!image) missing();
    response.type(image.mime).send(image.bytes);
  });

  router.get("/books/search", async (request, response) => {
    const query = string(request.query.q, 150, true);
    const rawPage = request.query.page ?? "1";
    if (typeof rawPage !== "string" || !/^[1-9]\d{0,6}$/.test(rawPage)) invalid("검색 페이지를 확인해 주세요.");
    response.set("Cache-Control", "no-store").json(await searchBooks(query, Number(rawPage)));
  });

  router.get("/books/details", async (request, response) => {
    const isbn = isbn13(string(request.query.isbn, 30, true));
    if (!isbn) invalid("ISBN을 확인해 주세요.");
    response.set("Cache-Control", "no-store").json(await getBookDetails(isbn, request.query.cover === "yes", request.query.pages !== "no"));
  });

  router.post("/books", async (request, response) => {
    const owner = response.locals.user.id;
    const book = id(request.body?.id);
    const title = string(request.body?.title, 150, true);
    const author = string(request.body?.author ?? "", 100);
    const publisher = string(request.body?.publisher ?? "", 150);
    const pages = request.body?.pages == null ? null : integer(request.body.pages, 1, 100000);
    const coverUrl = bookCoverUrl(request.body?.coverUrl);
    const isbn = (request.body?.isbn == null ? "" : string(request.body.isbn, 30)).replace(/[\s-]/g, "").toUpperCase();
    if (isbn && !/^(?:\d{9}[0-9X]|\d{13})$/.test(isbn)) invalid("ISBN을 확인해 주세요.");
    if (request.body?.coverUrl != null && !coverUrl) invalid("표지 이미지 주소를 확인해 주세요.");
    const savedBook = await transaction(pool, owner, async (db) => {
      const { rows: [existing] } = await db.query(
        "SELECT id FROM books WHERE user_id = $1 AND (id = $2 OR isbn = $3) ORDER BY (id = $2) DESC LIMIT 1",
        [owner, book, isbn || null]);
      if (existing) return existing.id as string;
      const cover = await attach(db, owner, request.body?.cover);
      await db.query(`INSERT INTO books (id, user_id, title, author, total_pages, cover_id, cover_url, isbn, publisher)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`, [book, owner, title, author, pages, cover, coverUrl, isbn || null, publisher]);
      return book;
    });
    response.status(savedBook === book ? 201 : 200).json({ id: savedBook });
  });

  router.post("/books/total-pages", async (request, response) => {
    const book = id(request.body?.book);
    const pages = integer(request.body?.pages, 1, 100000);
    const owner = response.locals.user.id;
    await transaction(pool, owner, async (db) => {
      const { rows: [ownedBook] } = await db.query(`SELECT total_pages,
        (SELECT GREATEST(max(last_page), max(reflection_page)) FROM reading_records WHERE book_id = $1) AS recorded_page
        FROM books WHERE id = $1 AND user_id = $2`, [book, owner]);
      if (!ownedBook) missing();
      if (ownedBook.total_pages === pages) return;
      if (pages < (ownedBook.recorded_page ?? 0)) invalid("이미 기록한 쪽수 이상을 입력해 주세요.");
      await db.query("UPDATE books SET total_pages = $2 WHERE id = $1", [book, pages]);
    });
    response.status(204).end();
  });

  router.post("/books/completion", async (request, response) => {
    const book = id(request.body?.book);
    const completed = request.body?.completed;
    if (typeof completed !== "boolean") invalid("완독 상태를 확인해 주세요.");
    const result = await pool.query(`UPDATE books
      SET manually_completed_on = CASE WHEN $3 THEN
        COALESCE(manually_completed_on, (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Seoul')::date)
        ELSE NULL END
      WHERE id = $1 AND user_id = $2 AND (total_pages IS NULL OR NOT $3)`, [book, response.locals.user.id, completed]);
    if (!result.rowCount) missing();
    response.status(204).end();
  });

  router.post("/books/remove", async (request, response) => {
    const owner = response.locals.user.id;
    const book = id(request.body?.book);
    await transaction(pool, owner, async (db) => {
      const { rows: [ownedBook] } = await db.query(
        "SELECT cover_id FROM books WHERE id = $1 AND user_id = $2", [book, owner],
      );
      if (!ownedBook) missing();
      const { rows: attachments } = await db.query(
        `SELECT drawing_id, ${recordPhotoIds} AS photo_ids FROM reading_records r WHERE book_id = $1 AND user_id = $2`, [book, owner],
      );
      await db.query("DELETE FROM books WHERE id = $1 AND user_id = $2", [book, owner]);
      const images = [ownedBook.cover_id, ...attachments.flatMap(({ photo_ids, drawing_id }) => [...photo_ids, drawing_id])].filter(Boolean);
      if (images.length) await db.query("DELETE FROM images WHERE user_id = $1 AND id = ANY($2::uuid[])", [owner, images]);
    });
    response.status(204).end();
  });

  router.post("/records", async (request, response) => {
    const owner = response.locals.user.id;
    const record = id(request.body?.id);
    const book = id(request.body?.book);
    const edit = request.body?.edit === true;
    const photosInput: unknown = request.body?.photos;
    if (photosInput !== undefined && (!Array.isArray(photosInput) || photosInput.length > maximumRecordPhotos ||
      photosInput.some((photo) => typeof photo !== "string" || !photo))) {
      invalid("한 기록에 사진을 최대 5장까지 첨부할 수 있어요.");
    }
    const schedule = request.body?.readingSchedule;
    const started = schedule === undefined ? null : readingDate(schedule?.startedOn);
    const ended = schedule === undefined ? null : readingDate(schedule?.endedOn);
    if (started && ended && started > ended) invalid("시작일은 종료일보다 늦을 수 없어요.");
    const noteInput = request.body?.text === undefined ? undefined : string(request.body.text ?? "", 6000);
    const quote = request.body?.quote === undefined ? undefined : string(request.body.quote, 6000);
    const moodInput = request.body?.mood === undefined ? undefined : string(request.body.mood ?? "", 10);
    if (moodInput !== undefined && !moods.includes(moodInput)) invalid("감정 스티커를 확인해 주세요.");
    const result = await transaction(pool, owner, async (db) => {
      const { rows: [existing] } = await db.query(`SELECT r.*, ${recordPhotoIds} AS photo_ids FROM reading_records r WHERE id = $1 AND user_id = $2 AND book_id = $3`, [record, owner, book]);
      if (edit && !existing) missing();
      if (!edit && existing) return { rewards: [], ...(await balance(db, owner)) };
      const savedReflection = schedule === undefined ? undefined : existing;
      const note = noteInput ?? savedReflection?.text ?? "";
      const mood = moodInput ?? savedReflection?.mood ?? "";
      const { rows: [ownedBook] } = await db.query(`SELECT total_pages, isbn,
        COALESCE((SELECT max(last_page) FROM reading_records WHERE book_id = $1), 0) AS current_page
        FROM books WHERE id = $1 AND user_id = $2`, [book, owner]);
      if (!ownedBook) missing();
      const maximumPage = ownedBook.total_pages ?? 100000;
      const hasReflectionPageInput = request.body?.reflectionPage !== undefined;
      const reflectionPage = !hasReflectionPageInput ? existing?.reflection_page ?? null
        : request.body.reflectionPage == null ? null : integer(request.body.reflectionPage, 1, maximumPage);
      let lastPage = hasReflectionPageInput
        ? existing?.last_page ?? (edit || reflectionPage === null || reflectionPage <= ownedBook.current_page ? null : reflectionPage)
        : request.body?.lastPage == null ? null : integer(request.body.lastPage, 1, maximumPage);
      const correctingCompletion = !edit && lastPage !== null &&
        ownedBook.current_page === ownedBook.total_pages && lastPage < ownedBook.current_page;
      if (lastPage !== null && !(hasReflectionPageInput && edit)) {
        const { rows: [bounds] } = await db.query(`WITH position AS (SELECT created_at FROM reading_records WHERE id = $2 AND book_id = $1)
          SELECT max(last_page) FILTER (WHERE (NOT $3::boolean OR (created_at, id) < ((SELECT created_at FROM position), $2))
            AND (NOT $4::boolean OR last_page < $5)) AS previous,
          min(last_page) FILTER (WHERE $3::boolean AND (created_at, id) > ((SELECT created_at FROM position), $2)) AS following
          FROM reading_records WHERE book_id = $1 AND id <> $2`, [book, record, edit, correctingCompletion, ownedBook.total_pages]);
        if (lastPage < (bounds.previous ?? 1) || lastPage > (bounds.following ?? maximumPage)) invalid("앞뒤 기록 사이의 쪽수를 입력해 주세요.");
      }
      const newlyCompleted = lastPage !== null && lastPage === ownedBook.total_pages && ownedBook.current_page < ownedBook.total_pages;
      if (started && ended) {
        await db.query("UPDATE books SET reading_started_on = $2, reading_ended_on = $3 WHERE id = $1", [book, started, ended]);
        if (!edit && (lastPage ?? 0) === ownedBook.current_page && !note && !quote && !mood &&
          request.body?.drawing == null && request.body?.photo == null && !photosInput?.length) {
          return { rewards: [], ...(await balance(db, owner)) };
        }
      } else if (newlyCompleted) {
        await db.query("UPDATE books SET reading_ended_on = NULL WHERE id = $1 AND reading_ended_on IS NOT NULL", [book]);
      }
      const drawing = request.body?.drawing === undefined ? existing?.drawing_id ?? null : await attach(db, owner, request.body.drawing);
      const previousPhotos: string[] = existing?.photo_ids ?? [];
      let photos = previousPhotos;
      if (photosInput !== undefined) {
        photos = [];
        for (const input of photosInput) {
          if (photos.includes(input)) invalid("같은 첨부 사진을 중복해서 저장할 수 없어요.");
          const image = previousPhotos.includes(input) ? input : await attach(db, owner, input);
          if (!image) invalid("첨부 사진을 확인해 주세요.");
          photos.push(image);
        }
      } else if (request.body?.photo !== undefined) {
        const image = await attach(db, owner, request.body.photo);
        photos = image ? [image] : [];
      }
      const photo = photos[0] ?? null;
      const previousStage = existing ? (await growth(db, owner, (await balance(db, owner)).earnedDays)).stage : 0;
      const savedQuote = quote ?? existing?.quote ?? "";
      const hasContent = note || savedQuote || mood || drawing || photo;
      if (correctingCompletion) {
        await db.query("UPDATE reading_records SET last_page = $2 WHERE book_id = $1 AND last_page = $3",
          [book, lastPage, ownedBook.total_pages]);
        if (!hasContent) return { rewards: [], ...(await balance(db, owner)) };
        lastPage = null;
      }
      if (lastPage === null && !hasContent) invalid("쪽수나 감상을 남겨 주세요.");
      const savedReflectionPage = hasContent ? reflectionPage : null;
      if (existing) {
        await db.query("UPDATE reading_records SET last_page = $2, text = $3, mood = $4, drawing_id = $5, photo_id = $6, quote = $7, reflection_page = $8 WHERE id = $1",
          [record, lastPage, note, mood, drawing, photo, savedQuote, savedReflectionPage]);
      } else {
        await db.query("INSERT INTO reading_records (id, user_id, book_id, last_page, text, mood, drawing_id, photo_id, quote, reflection_page) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)",
          [record, owner, book, lastPage, note, mood, drawing, photo, savedQuote, savedReflectionPage]);
      }
      if (photos !== previousPhotos) {
        await db.query("DELETE FROM reading_record_photos WHERE record_id = $1", [record]);
        const extraPhotos = photos.slice(1);
        if (extraPhotos.length) {
          await db.query(`INSERT INTO reading_record_photos (user_id, record_id, position, image_id)
            SELECT $1, $2, position + 1, image_id FROM unnest($3::uuid[]) WITH ORDINALITY AS photo(image_id, position)`,
            [owner, record, extraPhotos]);
        }
      }
      if (existing) {
        const removed = [existing.drawing_id, ...previousPhotos].filter((image) => image && image !== drawing && !photos.includes(image));
        if (removed.length) await db.query("DELETE FROM images WHERE user_id = $1 AND id = ANY($2::uuid[])", [owner, removed]);
      }
      const { rows: [{ day, current, enabledAt }] } = await db.query(`SELECT ${readingDay}::text AS day,
        ${readingDay} = (clock_timestamp() AT TIME ZONE 'Asia/Seoul')::date AS current,
        (SELECT applied_at FROM schema_migrations WHERE name = '0021_reading_rewards.sql') AS "enabledAt"
        FROM reading_records WHERE id = $1`, [record]);
      const rewards: { kind: string; coins: number }[] = [];
      const { rows: [attendance] } = await db.query<{ coins: number }>(`INSERT INTO attendance_rewards (user_id, day)
        SELECT $1, $2::date WHERE EXISTS (SELECT 1 FROM reading_record_progress
          WHERE user_id = $1 AND day = $2::date AND pages_read > 0) AND $3
        ON CONFLICT DO NOTHING RETURNING coins`, [owner, day, current]);
      if (attendance) rewards.push({ kind: "attendance", coins: attendance.coins });

      if (current) {
        const { rows } = await db.query(`WITH totals AS (
          SELECT LEAST(4, COALESCE(sum(pages_read), 0)::int / 15) AS pages,
            EXISTS (SELECT 1 FROM reading_records WHERE user_id = $1
              AND ${readingDay} = $2::date AND created_at >= $5 AND ${hasReflection}) AS reflected
          FROM reading_record_progress progress JOIN reading_records record USING (id)
          WHERE progress.user_id = $1 AND progress.day = $2::date AND record.created_at >= $5
        )
        INSERT INTO reading_coin_rewards (user_id, day, kind, reward_key, coins)
        SELECT $1, $2::date, kind, reward_key, coins FROM totals
        CROSS JOIN LATERAL (
          SELECT 'pages' AS kind, $2::text || ':' || step AS reward_key, 1 AS coins
          FROM generate_series(1, totals.pages) AS step
          UNION ALL SELECT 'reflection', $2::text, 3 WHERE totals.reflected
          UNION ALL SELECT 'completion', $3::text, 7 WHERE $4 AND (
            SELECT count(*) FROM reading_coin_rewards
            WHERE user_id = $1 AND day = $2::date AND kind = 'completion') < 2
        ) AS awards ON CONFLICT DO NOTHING RETURNING kind, coins`,
        [owner, day, ownedBook.isbn || book,
          newlyCompleted && (!existing || existing.created_at >= enabledAt), enabledAt]);
        rewards.push(...rows);
      }
      await db.query(`INSERT INTO inventory (user_id, item_id, paid)
        SELECT $1, id, 0 FROM furniture WHERE attendance_required > 0
        AND attendance_required <= (SELECT count(*) FROM attendance_rewards WHERE user_id = $1) ON CONFLICT DO NOTHING`, [owner]);
      const account = await balance(db, owner);
      const { stage } = await growth(db, owner, account.earnedDays);
      await db.query(`INSERT INTO reading_growth (user_id, stage) VALUES ($1,$2)
        ON CONFLICT (user_id) DO UPDATE SET stage = GREATEST(reading_growth.stage, excluded.stage)`, [owner, Math.max(stage, previousStage)]);
      return { rewards, ...account };
    });
    response.json(result);
  });

  router.post("/records/remove-reflection", async (request, response) => {
    const owner = response.locals.user.id;
    const record = id(request.body?.id);
    const book = id(request.body?.book);
    await transaction(pool, owner, async (db) => {
      const { rows: [existing] } = await db.query(
        `SELECT last_page, drawing_id, ${recordPhotoIds} AS photo_ids FROM reading_records r WHERE id = $1 AND user_id = $2 AND book_id = $3`,
        [record, owner, book],
      );
      if (!existing) missing();
      if (existing.last_page === null) {
        await db.query("DELETE FROM reading_records WHERE id = $1", [record]);
      } else {
        await db.query(`UPDATE reading_records SET text = '', quote = '', mood = '', drawing_id = NULL, photo_id = NULL, reflection_page = NULL
          WHERE id = $1`, [record]);
      }
      await db.query("DELETE FROM reading_record_photos WHERE record_id = $1", [record]);
      const attachments = [existing.drawing_id, ...existing.photo_ids].filter(Boolean);
      if (attachments.length) {
        await db.query("DELETE FROM images WHERE user_id = $1 AND id = ANY($2::uuid[])", [owner, attachments]);
      }
    });
    response.status(204).end();
  });

  router.post("/favorites", async (request, response) => {
    const book = id(request.body?.book);
    const favorite = request.body?.favorite;
    if (typeof favorite !== "boolean") invalid("좋아요 상태를 확인해 주세요.");
    const updated = await pool.query("UPDATE books SET favorite = $3 WHERE user_id = $1 AND id = $2",
      [response.locals.user.id, book, favorite]);
    if (!updated.rowCount) missing();
    response.status(204).end();
  });

  router.post("/ratings", async (request, response) => {
    const book = id(request.body?.book);
    const rating = bookRating(request.body?.rating);
    const updated = await pool.query("UPDATE books SET rating = $3 WHERE user_id = $1 AND id = $2",
      [response.locals.user.id, book, rating]);
    if (!updated.rowCount) missing();
    response.status(204).end();
  });

  router.post("/story-recommendation", async (request, response) => {
    const book = id(request.body?.book);
    const recommendation = string(request.body?.recommendation, 240);
    const rating = request.body?.rating === undefined ? null : bookRating(request.body.rating);
    const updated = await pool.query(`UPDATE books SET story_recommendation = $3, rating = COALESCE($4, rating),
      story_ribbon = CASE
        WHEN $3 = '' AND COALESCE($4, rating) = 0 THEN NULL
        WHEN COALESCE(story_recommendation, featured_reason, '') = '' AND rating = 0 THEN floor(random() * 4)::smallint
        ELSE story_ribbon
      END
      WHERE user_id = $1 AND id = $2 AND featured_slot IS NOT NULL`, [response.locals.user.id, book, recommendation, rating]);
    if (!updated.rowCount) missing();
    response.status(204).end();
  });

  router.get("/exhibitions", async (request, response) => {
    const owner = response.locals.user.id;
    const before = request.query.before ?? null;
    if (before !== null && (typeof before !== "string" || !/^[1-9][0-9]{0,18}$/.test(before) ||
      BigInt(before) > 9223372036854775807n)) invalid("지난 전시 주소를 확인해 주세요.");
    const { rows } = await pool.query(`SELECT id::text, archived_at, books FROM cafe_exhibitions
      WHERE user_id = $1 AND ($2::bigint IS NULL OR cafe_exhibitions.id < $2::bigint)
      ORDER BY cafe_exhibitions.id DESC LIMIT 21`, [owner, before]);
    const exhibitions = rows.slice(0, 20);
    response.set("Cache-Control", "no-store").json({
      exhibitions, next: rows.length > exhibitions.length ? exhibitions.at(-1)?.id : null,
    });
  });

  router.post("/featured/reason", async (request, response) => {
    const owner = response.locals.user.id;
    const book = id(request.body?.book);
    const reason = string(request.body?.reason, 240);
    await transaction(pool, owner, async (db) => {
      const updated = await db.query("UPDATE books SET featured_reason = $3 WHERE user_id = $1 AND id = $2 AND featured_slot IS NOT NULL",
        [owner, book, reason]);
      if (!updated.rowCount) missing();
    });
    response.status(204).end();
  });

  router.post("/featured", async (request, response) => {
    const owner = response.locals.user.id;
    const slot = integer(request.body?.slot, 1, 6);
    const book = request.body?.book == null ? null : id(request.body.book);
    await transaction(pool, owner, async (db) => {
      const { rows: [current] } = await db.query("SELECT id FROM books WHERE user_id = $1 AND featured_slot = $2", [owner, slot]);
      if ((current?.id ?? null) === (book?.toLowerCase() ?? null)) return;
      await db.query(`INSERT INTO cafe_exhibitions (user_id, books)
        SELECT $1, jsonb_agg(jsonb_build_object('title', title, 'author', author, 'reason', featured_reason) ORDER BY featured_slot)
        FROM books WHERE user_id = $1 AND featured_slot IS NOT NULL
        HAVING bool_or(featured_slot = $2 OR id = $3)`, [owner, slot, book]);
      await db.query("UPDATE books SET featured_slot = NULL, featured_reason = '' WHERE user_id = $1 AND featured_slot = $2", [owner, slot]);
      if (book && !(await db.query("UPDATE books SET featured_slot = $3 WHERE user_id = $1 AND id = $2", [owner, book, slot])).rowCount) missing();
    });
    response.status(204).end();
  });

  router.post("/furniture/:action", async (request, response) => {
    const owner = response.locals.user.id;
    const action = request.params.action;
    if (action !== "buy" && action !== "apply") missing();
    const reset = action === "apply" && request.body?.reset === true;
    const changes = action === "apply" && request.body?.changes !== undefined ? request.body.changes : [request.body];
    if (!Array.isArray(changes) || (!reset && changes.length === 0) || changes.length > 14) invalid("가구 변경 목록을 확인해주세요.");
    await transaction(pool, owner, async (db) => {
      if (reset) await db.query("DELETE FROM room WHERE user_id = $1", [owner]);
      const categories = new Set<string>();
      for (const change of changes) {
        const item = string(change?.item, 60, true);
        const { rows: [entry] } = await db.query(`SELECT f.*, EXISTS (SELECT 1 FROM inventory WHERE user_id = $1 AND item_id = f.id) AS owned
          FROM furniture f WHERE id = $2`, [owner, item]);
        if (!entry) missing();
        const owned = entry.owned || defaultFurnitureIds.includes(item);
        if (action === "apply") {
          if (!owned) throw new ApiError(409, "ITEM_NOT_OWNED", "보유한 가구만 적용할 수 있어요.");
          if (categories.has(entry.category)) invalid("종류마다 하나의 가구 변경만 저장할 수 있어요.");
          categories.add(entry.category);
          const { position, visible } = change;
          if (visible !== undefined && typeof visible !== "boolean") {
            throw new ApiError(400, "INVALID_VISIBILITY", "가구 표시 상태를 확인해주세요.");
          }
          const validOffset = (value: unknown) => typeof value === "number" && Number.isFinite(value) && Math.abs(value) <= 100;
          if (position !== undefined && (["shelf", "awning", "signboard"].includes(entry.category) ||
            !validOffset(position?.x) || !validOffset(position?.y))) {
            throw new ApiError(400, "INVALID_POSITION", "가구 위치를 확인해주세요.");
          }
          const scale = position?.scale;
          if (scale !== undefined && (["wall", "floor", "background"].includes(entry.category) ||
            typeof scale !== "number" || !Number.isFinite(scale) || scale < 0.5 || scale > 1.5)) {
            throw new ApiError(400, "INVALID_SCALE", "가구 크기를 확인해주세요.");
          }
          await db.query(`INSERT INTO room (user_id, category, item_id, x, y, visible, scale)
            VALUES ($1,$2,$3,COALESCE($4::double precision,0),COALESCE($5::double precision,0),$6,COALESCE($7::double precision,1))
            ON CONFLICT (user_id, category) DO UPDATE SET item_id = excluded.item_id, visible = excluded.visible,
            x = COALESCE($4, room.x), y = COALESCE($5, room.y), scale = COALESCE($7, room.scale)`,
          [owner, entry.category, item, position?.x ?? null, position?.y ?? null, visible ?? true, scale ?? null]);
        } else if (!owned) {
          if (entry.shop_archived || item === "ornament-none") throw new ApiError(409, "ITEM_ARCHIVED", "상점에서 판매가 종료된 가구예요.");
          if (entry.attendance_required) throw new ApiError(409, "ATTENDANCE_REQUIRED", "출석 보상으로 받을 수 있는 가구예요.");
          const missingCoins = entry.price - (await balance(db, owner)).coins;
          if (missingCoins > 0) throw new ApiError(409, "INSUFFICIENT_COINS", `${missingCoins}코인이 더 필요해요.`);
          await db.query("INSERT INTO inventory (user_id, item_id, paid) VALUES ($1,$2,$3)", [owner, item, entry.price]);
        }
      }
    });
    response.status(204).end();
  });

  return router;
}
