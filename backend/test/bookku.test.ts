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
    assert.equal((await get("/ready", owner)).status, 200);
    assert.equal((await get("/auth/admin", owner)).status, 403);
    const { user } = await (await get("/auth/me", owner)).json();
    const book = randomUUID();
    const bookBody = { id: book, title: "별빛 도서관", author: "테스트", pages: 50, cover: pixel, isbn: "9781234567897" };
    for (const result of await Promise.all([post("/bookku/books", bookBody, owner), post("/bookku/books", bookBody, owner)])) {
      assert.equal(result.status, 201, await result.text());
    }
    const duplicateBook = await post("/bookku/books", { ...bookBody, id: randomUUID() }, owner);
    assert.equal(duplicateBook.status, 200);
    assert.equal((await duplicateBook.json()).id, book);
    assert.equal((await post("/bookku/ratings", { book, rating: 4 }, other)).status, 404);
    assert.equal((await post("/bookku/ratings", { book, rating: 6 }, owner)).status, 400);
    assert.equal((await post("/bookku/ratings", { book, rating: 4 }, owner)).status, 204);
    assert.equal((await (await get("/bookku", owner)).json()).books[0].rating, 4);
    assert.equal((await post("/bookku/ratings", { book, rating: 0 }, owner)).status, 204);
    assert.equal((await (await get("/bookku", owner)).json()).books[0].rating, 0);
    assert.equal((await post("/bookku/favorites", { book, favorite: true }, other)).status, 404);
    assert.equal((await post("/bookku/favorites", { book, favorite: true }, owner)).status, 204);
    let data = await (await get("/bookku", owner)).json();
    assert.deepEqual(
      data.furniture.filter((item: { owned: boolean }) => item.owned).map((item: { id: string }) => item.id).sort(),
      ["awning-basic", "decor-basic", "floor-basic", "rug-basic", "shelf-basic", "signboard-basic", "sofa-basic", "table-basic", "wall-basic"],
    );
    assert.equal((await post("/bookku/furniture/apply", { item: "sofa-mermaid-coral-palace" }, owner)).status, 409);
    assert.equal((await post("/bookku/furniture/apply", { item: "background-home" }, owner)).status, 409);
    const basicLight = data.furniture.find((item: { id: string }) => item.id === "light-basic");
    assert.equal(basicLight.price, 60);
    assert.equal(data.furniture.find((item: { id: string }) => item.id === "shelf-basic").price, 0);
    assert.equal(data.furniture.find((item: { id: string }) => item.id === "ornament-cat").price, 900);
    assert.equal(basicLight.owned, false);
    assert.equal(data.room.ornament, undefined);
    for (const deleted of ["plant-basic", "shelf-pink", "decor-purple-bear", "signboard-garden"]) {
      assert(!data.furniture.some((item: { id: string }) => item.id === deleted), deleted);
    }
    assert.equal(data.books.length, 1);
    assert.equal(data.books[0].favorite, true);
    assert.equal((await post("/bookku/favorites", { book, favorite: false }, owner)).status, 204);
    const afterUnlike = await (await get("/bookku", owner)).json();
    assert.equal(afterUnlike.books[0].favorite, false);
    assert.equal(data.books[0].isbn, bookBody.isbn);
    for (const id of [
      "decor-basic", "decor-green-bear", "decor-mint-bear", "decor-pink-checkered",
      "decor-purple-cat", "decor-squirrel", "decor-yellow-bear",
    ]) {
      assert(data.furniture.some((item: { id: string; category: string }) => item.id === id && item.category === "decor"), id);
    }
    assert.equal((await get("/bookku/images/" + data.books[0].cover_id, owner)).headers.get("content-type"), "image/png");
    assert.equal((await get("/bookku/images/" + data.books[0].cover_id, other)).status, 404);
    const record = randomUUID();
    assert.equal((await post("/bookku/records", { id: record, book, lastPage: 10 }, other)).status, 404);
    const reading = { id: record, book, lastPage: 10, text: "첫 날", mood: "기뻐요", drawing: pixel, photo: pixel };
    const readResults = await Promise.all([post("/bookku/records", reading, owner), post("/bookku/records", reading, owner)]);
    for (const result of readResults) assert.equal(result.status, 200, result.ok ? undefined : await result.text());
    const awarded = await Promise.all(readResults.map((response) => response.json()));
    assert.deepEqual(awarded.map(({ rewards }) => rewards.length).sort(), [0, 2]);
    assert(awarded.every(({ coins }) => coins === 10));
    const readingSchedule = { startedOn: "2026-11-20", endedOn: "2026-11-27" };
    const last = { id: randomUUID(), book, lastPage: 50, readingSchedule };
    assert.equal((await post("/bookku/records", {
      ...last, readingSchedule: { ...readingSchedule, endedOn: "2026-11-19" },
    }, owner)).status, 400);
    const completion = await post("/bookku/records", last, owner);
    assert.equal(completion.status, 200, completion.ok ? undefined : await completion.text());
    assert.equal((await completion.json()).coins, 10);
    const updatedEnd = "2026-11-28";
    assert.equal((await post("/bookku/records", {
      ...last, id: randomUUID(), readingSchedule: { ...readingSchedule, endedOn: updatedEnd },
    }, owner)).status, 200);
    assert.equal((await post("/bookku/records", { ...reading, edit: true, lastPage: 12, photo: null }, owner)).status, 200);
    assert.equal((await post("/bookku/records", { id: randomUUID(), book, text: "감상만" }, owner)).status, 200);
    data = await (await get("/bookku", owner)).json();
    assert.equal(data.coins, 10);
    assert.equal(data.earnedDays, 1);
    assert.deepEqual(data.attendanceDays, [data.records[0].day]);
    assert.equal(data.books[0].current_page, 50);
    assert.equal(data.books[0].reading_started_on, readingSchedule.startedOn);
    assert.equal(data.books[0].reading_ended_on, updatedEnd);
    assert.deepEqual(data.records.map((entry: { pages_read: number }) => entry.pages_read), [0, 38, 12]);
    assert.equal(data.records[2].photo_id, null);
    assert.equal((await post("/bookku/records", { id: record, book, lastPage: 12, edit: true,
      readingSchedule: { ...readingSchedule, endedOn: updatedEnd } }, owner)).status, 200);
    const pageOnlyEdit = (await (await get("/bookku", owner)).json()).records.find((entry: { id: string }) => entry.id === record);
    assert.equal(pageOnlyEdit.text, reading.text);
    assert.equal(pageOnlyEdit.mood, reading.mood);
    assert.equal(pageOnlyEdit.drawing_id, data.records[2].drawing_id);
    const quoteRecord = { id: randomUUID(), book };
    assert.equal((await post("/bookku/records", { ...quoteRecord, quote: "  별빛이 길을 비췄다.  " }, owner)).status, 200);
    assert.equal((await post("/bookku/records", { ...quoteRecord, edit: true, text: "그 장면이 기억에 남았어요." }, owner)).status, 200);
    data = await (await get("/bookku", owner)).json();
    const quoteEntry = data.records.find((entry: { id: string }) => entry.id === quoteRecord.id);
    assert.equal(quoteEntry.quote, "별빛이 길을 비췄다.");
    assert.equal(quoteEntry.text, "그 장면이 기억에 남았어요.");
    assert.equal(quoteEntry.last_page, null);
    assert.equal(data.coins, 10);
    assert.equal((await post("/bookku/records", { ...quoteRecord, edit: true, quote: "" }, owner)).status, 400);
    const otherBook = randomUUID();
    assert.equal((await post("/bookku/books", { ...bookBody, id: otherBook }, other)).status, 201);
    const first = { id: randomUUID(), book: otherBook, lastPage: 8 };
    const justQuote = { id: randomUUID(), book: otherBook, quote: "기억하고 싶은 문장" };
    const steps = [first, justQuote, { ...justQuote, edit: true, quote: "수정한 문장" },
      { id: randomUUID(), book: otherBook, lastPage: 20 }];
    for (const [index, expected] of [5, 10, 10, 10].entries()) {
      const saved = await post("/bookku/records", steps[index], other);
      assert.equal(saved.status, 200, saved.ok ? undefined : await saved.text());
      assert.equal((await saved.json()).coins, expected);
    }
    const { user: otherUser } = await (await get("/auth/me", other)).json();
    await pool.query(`INSERT INTO attendance_rewards (user_id, day)
      SELECT $1, (now() AT TIME ZONE 'Asia/Seoul')::date - n FROM generate_series(1, 2) AS n`, [otherUser.id]);
    const growth = await (await get("/bookku", other)).json();
    assert.deepEqual(growth.growth, { stage: 1, reflectionDays: 1 });
    assert.equal(growth.coinHistory.filter((entry: { kind: string }) => entry.kind === "pages").length, 0);
    const storyRecommendation = "책 이야기에서 입력한 추천사";
    const storyBody = { book, recommendation: storyRecommendation, rating: 5 };
    assert.equal((await post("/bookku/story-recommendation", storyBody, owner)).status, 404);
    assert.equal((await post("/bookku/featured", { slot: 2, book }, owner)).status, 204);
    assert.equal((await post("/bookku/story-recommendation", storyBody, other)).status, 404);
    assert.equal((await post("/bookku/story-recommendation", { ...storyBody, recommendation: "가".repeat(241) }, owner)).status, 400);
    assert.equal((await post("/bookku/story-recommendation", { ...storyBody, rating: 6 }, owner)).status, 400);
    const beforeRecommendation = (await (await get("/bookku", owner)).json()).books[0];
    assert.equal(beforeRecommendation.story_recommendation, null);
    assert.equal(beforeRecommendation.rating, 0);
    assert.equal((await post("/bookku/story-recommendation", { book, recommendation: storyRecommendation }, owner)).status, 204);
    const textOnlyRecommendation = (await (await get("/bookku", owner)).json()).books[0];
    assert.equal(textOnlyRecommendation.story_recommendation, storyRecommendation);
    assert.equal(textOnlyRecommendation.rating, 0);
    assert.ok([0, 1, 2, 3].includes(textOnlyRecommendation.story_ribbon));
    assert.equal((await post("/bookku/story-recommendation", storyBody, owner)).status, 204);
    const reason = "별빛이 길을 알려주는 장면이 좋아요.";
    assert.equal((await post("/bookku/featured/reason", { book, reason }, other)).status, 404);
    assert.equal((await post("/bookku/featured/reason", { book, reason }, owner)).status, 204);
    assert.equal((await (await get("/bookku", owner)).json()).books[0].featured_reason, reason);
    assert.equal((await post("/bookku/featured", { slot: 2, book }, owner)).status, 204);
    assert.deepEqual((await (await get("/bookku/exhibitions", owner)).json()).exhibitions, []);
    assert.equal((await post("/bookku/featured", { slot: 2, book: null }, owner)).status, 204);
    assert.equal((await post("/bookku/story-recommendation", storyBody, owner)).status, 404);
    assert.equal((await post("/bookku/featured/reason", { book, reason }, owner)).status, 404);
    const archived = await (await get("/bookku/exhibitions", owner)).json();
    assert.deepEqual(archived.exhibitions[0].books, [{ title: bookBody.title, author: bookBody.author, reason }]);
    assert.deepEqual((await (await get("/bookku/exhibitions", other)).json()).exhibitions, []);
    assert.equal((await post("/bookku/featured", { slot: 6, book }, owner)).status, 204);
    assert.equal((await post("/bookku/featured", { slot: 7, book }, owner)).status, 400);
    assert.equal((await (await get("/bookku", owner)).json()).books[0].featured_reason, "");
    const recommended = (await (await get("/bookku", owner)).json()).books[0];
    assert.equal(recommended.story_recommendation, storyRecommendation);
    assert.equal(recommended.rating, 5);
    assert.equal(recommended.story_ribbon, textOnlyRecommendation.story_ribbon);
    assert.equal((await post("/bookku/story-recommendation", { book, recommendation: "", rating: 0 }, owner)).status, 204);
    assert.equal((await (await get("/bookku", owner)).json()).books[0].story_ribbon, null);
    assert.equal((await post("/bookku/furniture/buy", { item: "shelf-pink" }, owner)).status, 404);
    const insufficient = await post("/bookku/furniture/buy", { item: "shelf-frog-pond" }, owner);
    assert.equal(insufficient.status, 409);
    assert.equal((await insufficient.json()).error.message, "2,690코인이 더 필요해요.");
    await pool.query("UPDATE furniture SET shop_archived = true WHERE id = 'shelf-frog-pond'");
    await pool.query(`INSERT INTO attendance_rewards (user_id, day, coins)
      SELECT $1, current_date - n, 136 FROM generate_series(1, 20) AS n`, [user.id]);
    const archivedPurchase = await post("/bookku/furniture/buy", { item: "shelf-frog-pond" }, owner);
    assert.equal(archivedPurchase.status, 409);
    assert.equal((await archivedPurchase.json()).error.code, "ITEM_ARCHIVED");
    await pool.query("UPDATE furniture SET shop_archived = false WHERE id = 'shelf-frog-pond'");
    for (const result of await Promise.all([0, 1].map(() => post("/bookku/furniture/buy", { item: "shelf-frog-pond" }, owner)))) {
      assert.equal(result.status, 204);
    }
    assert.equal((await post("/bookku/furniture/apply", { item: "shelf-frog-pond" }, owner)).status, 204);
    assert.equal((await post("/bookku/furniture/apply", { item: "shelf-frog-pond", position: { x: 1, y: 1 } }, owner)).status, 400);
    data = await (await get("/bookku", owner)).json();
    assert.equal(data.coins, 30);
    assert.equal(data.room.shelf, "shelf-frog-pond");
    assert.equal(data.books[0].featured_slot, 6);
    assert.equal(data.books[0].current_page, 50);

    const ornament = "ornament-cat";
    assert.equal((await post("/bookku/furniture/apply", { item: ornament }, owner)).status, 409);
    await pool.query(`INSERT INTO attendance_rewards (user_id, day, coins)
      SELECT $1, current_date - n, 150 FROM generate_series(21, 26) AS n`, [user.id]);
    assert.equal((await post("/bookku/furniture/buy", { item: ornament }, owner)).status, 204);
    assert.equal((await post("/bookku/furniture/apply", { item: ornament, position: { x: 7.25, y: -4.5 } }, owner)).status, 204);
    assert.equal((await post("/bookku/furniture/apply", { item: ornament }, owner)).status, 204);
    data = await (await get("/bookku", owner)).json();
    assert.equal(data.room.ornament, ornament);
    assert.deepEqual(data.roomPositions.ornament, { x: 7.25, y: -4.5 });
    assert.equal((await post("/bookku/furniture/apply", { item: ornament, visible: false }, owner)).status, 204);
    const hiddenRoom = await (await get("/bookku", owner)).json();
    assert.equal(hiddenRoom.room.ornament, undefined);
    assert(hiddenRoom.roomHidden.includes("ornament"));
    assert.equal((await post("/bookku/furniture/apply", { item: ornament, visible: true }, owner)).status, 204);
    const restoredRoom = await (await get("/bookku", owner)).json();
    assert.equal(restoredRoom.room.ornament, ornament);
    assert.deepEqual(restoredRoom.roomPositions.ornament, { x: 7.25, y: -4.5 });
    const changes = [{ item: ornament, visible: false }, { item: "table-basic", position: { x: 5, y: -2, scale: 1.2 } }];
    assert.equal((await post("/bookku/furniture/apply", { changes: [
      changes[0], { item: "shelf-frog-pond", position: { x: 1, y: 0 } },
    ] }, owner)).status, 400);
    assert.equal((await (await get("/bookku", owner)).json()).room.ornament, ornament);
    assert.equal((await post("/bookku/furniture/apply", { changes }, owner)).status, 204);
    const savedRoom = await (await get("/bookku", owner)).json();
    assert(savedRoom.roomHidden.includes("ornament"));
    assert.deepEqual(savedRoom.roomPositions.table, { x: 5, y: -2, scale: 1.2 });
    assert.equal((await post("/bookku/furniture/apply", {
      item: "table-basic", position: { x: 5, y: -2, scale: 2 },
    }, owner)).status, 400);
    assert.equal(data.coins, 30);

    assert.equal((await post("/bookku/books/remove", { book }, other)).status, 404);
    const removal = { book, id: record };
    assert.equal((await post("/bookku/records/remove-reflection", removal, other)).status, 404);
    const withReflection = (await (await get("/bookku", owner)).json()).records;
    const attachment = withReflection.find((entry: { id: string }) => entry.id === record).drawing_id;
    assert.equal((await post("/bookku/records/remove-reflection", removal, owner)).status, 204);
    const preserved = (await (await get("/bookku", owner)).json()).records.find((entry: { id: string }) => entry.id === record);
    assert.equal(preserved.last_page, 12);
    assert.equal(preserved.text, "");
    assert.equal(preserved.drawing_id, null);
    assert.equal((await get("/bookku/images/" + attachment, owner)).status, 404);
    assert.equal((await post("/bookku/records/remove-reflection", { book, id: quoteRecord.id }, owner)).status, 204);
    const afterRemoval = (await (await get("/bookku", owner)).json()).records;
    assert(!afterRemoval.some((entry: { id: string }) => entry.id === quoteRecord.id));
    assert.equal((await post("/bookku/records", { id: last.id, book, lastPage: 48, edit: true }, owner)).status, 200);
    const corrected = (await (await get("/bookku", owner)).json()).books.find((entry: { id: string }) => entry.id === book);
    assert.equal(corrected.current_page, 48);

    const completedAgain = { id: randomUUID(), book, lastPage: 50, text: "마지막 장 감상" };
    const duplicateCompletion = { ...completedAgain, id: randomUUID(), text: "완독 뒤에 남긴 감상" };
    assert.equal((await post("/bookku/records", completedAgain, owner)).status, 200);
    assert.equal((await post("/bookku/records", duplicateCompletion, owner)).status, 200);
    const correction = { id: randomUUID(), book, lastPage: 49, text: "쪽수를 바로잡았어요." };
    assert.equal((await post("/bookku/records", correction, owner)).status, 200);
    const correctedCompletion = await (await get("/bookku", owner)).json();
    assert.equal(correctedCompletion.books.find((entry: { id: string }) => entry.id === book).current_page, 49);
    for (const original of [completedAgain, duplicateCompletion]) {
      const entry = correctedCompletion.records.find((item: { id: string }) => item.id === original.id);
      assert.equal(entry.last_page, 49);
      assert.equal(entry.text, original.text);
    }
    const correctionNote = correctedCompletion.records.find((entry: { id: string }) => entry.id === correction.id);
    assert.equal(correctionNote.last_page, null);
    assert.equal(correctionNote.text, correction.text);

    const savedCover = correctedCompletion.books.find((entry: { id: string }) => entry.id === book).cover_id;
    const deletionNote = { id: randomUUID(), book, text: "삭제될 기록", drawing: pixel, photos: [pixel, pixel, pixel] };
    assert.equal((await post("/bookku/records", deletionNote, owner)).status, 200);
    const beforeDeletion = await (await get("/bookku", owner)).json();
    const saved = beforeDeletion.records.find((entry: { id: string }) => entry.id === deletionNote.id);
    assert.equal(saved.photo_ids.length, 3);
    assert.equal(saved.photo_id, saved.photo_ids[0]);
    for (const image of [...saved.photo_ids, saved.drawing_id]) {
      assert.equal((await get("/bookku/images/" + image, owner)).status, 200);
      assert.equal((await get("/bookku/images/" + image, other)).status, 404);
    }
    const [removedPhoto, keptPhoto, lastPhoto] = saved.photo_ids;
    const editPhotos = { id: deletionNote.id, book, edit: true, text: deletionNote.text };
    assert.equal((await post("/bookku/records", { ...editPhotos, photos: [keptPhoto, lastPhoto] }, owner)).status, 200);
    assert.equal((await get("/bookku/images/" + removedPhoto, owner)).status, 404);
    const afterPhotoEdit = (await (await get("/bookku", owner)).json()).records.find((entry: { id: string }) => entry.id === deletionNote.id);
    assert.deepEqual(afterPhotoEdit.photo_ids, [keptPhoto, lastPhoto]);
    assert.equal(afterPhotoEdit.drawing_id, saved.drawing_id);
    assert.equal((await post("/bookku/books/remove", { book }, owner)).status, 204);
    const afterDeletion = await (await get("/bookku", owner)).json();
    assert(!afterDeletion.books.some((entry: { id: string }) => entry.id === book));
    assert(!afterDeletion.records.some((entry: { book_id: string }) => entry.book_id === book));
    assert.equal((await get("/bookku/images/" + savedCover, owner)).status, 404);
    for (const image of [keptPhoto, lastPhoto, saved.drawing_id]) {
      assert.equal((await get("/bookku/images/" + image, owner)).status, 404);
    }

    const bookWithoutPages = randomUUID();
    assert.equal((await post("/bookku/books", { id: bookWithoutPages, title: "쪽수 없는 책", publisher: "직접 입력한 출판사", pages: null }, owner)).status, 201);
    assert.equal((await post("/bookku/records", { id: randomUUID(), book: bookWithoutPages, lastPage: 12 }, owner)).status, 200);
    const booksAfterReading = (await (await get("/bookku", owner)).json()).books;
    const bookAfterReading = booksAfterReading.find((entry: { id: string }) => entry.id === bookWithoutPages);
    assert.equal(bookAfterReading.publisher, "직접 입력한 출판사");
    assert.equal(bookAfterReading.total_pages, null);
    assert.equal(bookAfterReading.current_page, 12);

    const firstReflection = { id: randomUUID(), book: bookWithoutPages, reflectionPage: 20, text: "스무 쪽 감상" };
    const earlierReflection = { id: randomUUID(), book: bookWithoutPages, reflectionPage: 8, text: "여덟 쪽 감상" };
    assert.equal((await post("/bookku/records", firstReflection, owner)).status, 200);
    assert.equal((await post("/bookku/records", earlierReflection, owner)).status, 200);
    const { records: reflections } = await (await get("/bookku", owner)).json();
    assert.equal(reflections.find((entry: { id: string }) => entry.id === firstReflection.id).last_page, 20);
    const savedLocation = reflections.find((entry: { id: string }) => entry.id === earlierReflection.id);
    assert.equal(savedLocation.reflection_page, 8);
    assert.equal(savedLocation.last_page, null);

    const manualCompletion = { book: bookWithoutPages, completed: true };
    assert.equal((await post("/bookku/books/completion", manualCompletion, other)).status, 404);
    assert.equal((await post("/bookku/books/completion", manualCompletion, owner)).status, 204);
    assert.equal((await post("/bookku/books/completion", manualCompletion, owner)).status, 204);
    const completedBook = (await (await get("/bookku", owner)).json()).books
      .find((entry: { id: string }) => entry.id === bookWithoutPages);
    assert.match(completedBook.manually_completed_on, /^\d{4}-\d{2}-\d{2}$/);
    assert.equal(completedBook.total_pages, null);
    assert.equal(completedBook.current_page, 20);
    assert.equal((await post("/bookku/books/completion", { ...manualCompletion, completed: false }, owner)).status, 204);
    const reopenedBook = (await (await get("/bookku", owner)).json()).books
      .find((entry: { id: string }) => entry.id === bookWithoutPages);
    assert.equal(reopenedBook.manually_completed_on, null);

    assert.equal((await post("/bookku/books/total-pages", { book: bookWithoutPages, pages: 19 }, owner)).status, 400);
    assert.equal((await post("/bookku/books/total-pages", { book: bookWithoutPages, pages: 200 }, owner)).status, 204);
    assert.equal((await post("/bookku/books/completion", { ...manualCompletion, completed: false }, owner)).status, 204);
    const sizedBook = (await (await get("/bookku", owner)).json()).books
      .find((entry: { id: string }) => entry.id === bookWithoutPages);
    assert.equal(sizedBook.total_pages, 200);
    assert.equal(sizedBook.current_page, 20);

    assert.equal((await post("/bookku/books/total-pages", { book: bookWithoutPages, pages: 240 }, other)).status, 404);
    assert.equal((await post("/bookku/books/total-pages", { book: bookWithoutPages, pages: 240 }, owner)).status, 204);
    const resizedBook = (await (await get("/bookku", owner)).json()).books
      .find((entry: { id: string }) => entry.id === bookWithoutPages);
    assert.equal(resizedBook.total_pages, 240);
    assert.equal(resizedBook.current_page, 20);

    const restoredShelf = "shelf-purple";
    const restoredData = await (await get("/bookku", owner)).json();
    const restoredItem = restoredData.furniture.find((item: { id: string }) => item.id === restoredShelf);
    assert.equal(restoredItem.shop_archived, false);
    assert.equal(restoredItem.attendance_required, 0);
    assert.equal(restoredItem.price, 2700);
    assert.equal(restoredItem.owned, false);
    await pool.query("UPDATE attendance_rewards SET coins = coins + 2700 WHERE user_id = $1 AND day = current_date - 1", [user.id]);
    const beforePurchase = await (await get("/bookku", owner)).json();
    assert.equal((await post("/bookku/furniture/buy", { item: restoredShelf }, owner)).status, 204);
    assert.equal((await post("/bookku/furniture/buy", { item: restoredShelf }, owner)).status, 204);
    const afterPurchase = await (await get("/bookku", owner)).json();
    assert.equal(afterPurchase.coins, beforePurchase.coins - 2700);
    assert.equal(afterPurchase.furniture.find((item: { id: string }) => item.id === restoredShelf).owned, true);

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
    const rangeBook = randomUUID();
    assert.equal((await post("/bookku/books", { id: rangeBook, title: "건너 읽는 책", pages: 110 }, renewed)).status, 201);
    const { rows: [{ today, yesterday }] } = await pool.query(`SELECT
      ((now() AT TIME ZONE 'Asia/Seoul')::date)::text AS today,
      ((now() AT TIME ZONE 'Asia/Seoul')::date - 1)::text AS yesterday`);
    const pastRange = { id: randomUUID(), book: rangeBook, readOn: yesterday, pageRanges: [[1, 10]] };
    const pastSave = await post("/bookku/records", pastRange, renewed);
    assert.equal(pastSave.status, 200, pastSave.ok ? undefined : await pastSave.text());
    assert.deepEqual((await pastSave.json()).rewards, []);
    const jump = { id: randomUUID(), book: rangeBook, readOn: today, pageRanges: [[100, 110], [103, 108], [50, 55]] };
    const jumpSave = await post("/bookku/records", jump, renewed);
    assert.equal(jumpSave.status, 200, jumpSave.ok ? undefined : await jumpSave.text());
    assert.deepEqual((await jumpSave.json()).rewards, [{ kind: "pages", coins: 17 }]);
    data = await (await get("/bookku", renewed)).json();
    assert.equal(data.books.find((item: { id: string }) => item.id === rangeBook).range_pages, 27);
    assert.equal(data.books.find((item: { id: string }) => item.id === rangeBook).range_completed_on, null);
    const storedJump = data.records.find((item: { id: string }) => item.id === jump.id);
    assert.equal(storedJump.pages_read, 17);
    assert.equal((await post("/bookku/books/total-pages", { book: rangeBook, pages: 109 }, renewed)).status, 400);
    assert.deepEqual(storedJump.page_ranges, [[50, 55], [100, 110]]);
    assert.equal(data.records.find((item: { id: string }) => item.id === pastRange.id).day, yesterday);
    const coinsBeforeManual = data.coins;
    assert.equal((await post("/bookku/books/completion", { book: rangeBook, completed: true }, renewed)).status, 204);
    data = await (await get("/bookku", renewed)).json();
    const manuallyFinished = data.books.find((item: { id: string }) => item.id === rangeBook);
    assert.equal(manuallyFinished.manually_completed_on, today);
    assert.equal(manuallyFinished.current_page, 27);
    assert.equal(manuallyFinished.range_completed_on, null);
    assert.equal(data.coins, coinsBeforeManual);
    assert.equal(data.records.filter((item: { book_id: string }) => item.book_id === rangeBook).length, 2);
    const finish = { id: randomUUID(), book: rangeBook, completeBook: true };
    const finishSave = await post("/bookku/records", finish, renewed);
    assert.equal(finishSave.status, 200, finishSave.ok ? undefined : await finishSave.text());
    const finishRewards = (await finishSave.json()).rewards;
    assert.deepEqual(finishRewards, [{ kind: "pages", coins: 33 }, { kind: "completion", coins: 5 }]);
    const repeatedCompletion = await post("/bookku/records", { ...finish, id: randomUUID() }, renewed);
    assert.equal(repeatedCompletion.status, 200);
    assert.deepEqual((await repeatedCompletion.json()).rewards, []);
    const repeat = { ...jump, id: randomUUID() };
    assert.deepEqual((await (await post("/bookku/records", repeat, renewed)).json()).rewards, []);
    const { rows: credits } = await pool.query(`SELECT range_reward_pages FROM reading_records WHERE book_id = $1
      ORDER BY range_reward_pages`, [rangeBook]);
    assert.deepEqual(credits.map((row) => row.range_reward_pages), [0, 0, 17, 83]);
    data = await (await get("/bookku", renewed)).json();
    const fullyRead = data.books.find((item: { id: string }) => item.id === rangeBook);
    assert.equal(fullyRead.range_completed_on, today);
    assert.equal(fullyRead.manually_completed_on, null);
    const filledGap = data.records.find((item: { id: string }) => item.id === finish.id);
    assert.equal(filledGap.day, today);
    assert.equal(filledGap.pages_read, 83);
    assert.deepEqual(filledGap.page_ranges, [[11, 49], [56, 99]]);
    assert.equal((await post("/bookku/records", { ...jump, edit: true, pageRanges: [[110, 111]] }, renewed)).status, 400);

    const shortBook = randomUUID();
    assert.equal((await post("/bookku/books", { id: shortBook, title: "스물세 쪽 책", pages: 23 }, renewed)).status, 201);
    const shortSave = await post("/bookku/records", { id: randomUUID(), book: shortBook, completeBook: true, text: "두 번째 감상" }, renewed);
    assert.equal(shortSave.status, 200, shortSave.ok ? undefined : await shortSave.text());
    assert.deepEqual((await shortSave.json()).rewards, [{ kind: "completion", coins: 5 }]);
    const shortRecord = (await (await get("/bookku", renewed)).json()).records.find((entry: { book_id: string }) => entry.book_id === shortBook);
    assert.equal(shortRecord.pages_read, 23);
    const reopen = { id: randomUUID(), book: shortBook, reopenAt: 23, pageRanges: [], readOn: today };
    assert.equal((await post("/bookku/records", reopen, other)).status, 404);
    assert.equal((await post("/bookku/records", { ...reopen, reopenAt: 22 }, renewed)).status, 400);
    const reopened = await post("/bookku/records", reopen, renewed);
    assert.equal(reopened.status, 200, reopened.ok ? undefined : await reopened.text());
    const afterReopen = await (await get("/bookku", renewed)).json();
    const reopenedShortBook = afterReopen.books.find((item: { id: string }) => item.id === shortBook);
    assert.equal(reopenedShortBook.current_page, 22);
    assert.equal(reopenedShortBook.range_completed_on, null);
    const kept = afterReopen.records.find((item: { id: string }) => item.id === shortRecord.id);
    assert.equal(kept.text, "두 번째 감상");
    assert.deepEqual(kept.page_ranges, [[1, 22]]);
    const finishAgain = await post("/bookku/records", { id: randomUUID(), book: shortBook, completeBook: true }, renewed);
    assert.deepEqual((await finishAgain.json()).rewards, []);
    assert.equal((await post("/bookku/records", { ...reopen, id: randomUUID() }, renewed)).status, 200);

    const mixedBook = randomUUID();
    assert.equal((await post("/bookku/books", { id: mixedBook, title: "이어 읽기", pages: 100 }, renewed)).status, 201);
    const cumulative = { id: randomUUID(), book: mixedBook, lastPage: 20 };
    const overlap = { id: randomUUID(), book: mixedBook, readOn: today, pageRanges: [[15, 30]] };
    const remaining = { id: randomUUID(), book: mixedBook, completeBook: true };
    for (const entry of [cumulative, overlap]) {
      assert.equal((await post("/bookku/records", entry, renewed)).status, 200);
    }
    const mixedProgress = async () => {
      const result = await (await get("/bookku", renewed)).json();
      const item = result.books.find((entry: { id: string }) => entry.id === mixedBook);
      const pages = (id: string) => result.records.find((entry: { id: string }) => entry.id === id);
      return { item, pages };
    };
    const combined = await mixedProgress();
    assert.equal(combined.item.current_page, 30);
    assert.equal(combined.pages(cumulative.id).pages_read, 20);
    assert.equal(combined.pages(overlap.id).pages_read, 10);
    const { rows: [credited] } = await pool.query("SELECT range_reward_pages FROM reading_records WHERE id = $1", [overlap.id]);
    assert.equal(credited.range_reward_pages, 10);
    const reread = { id: randomUUID(), book: mixedBook, readOn: today, pageRanges: [[6, 15]] };
    const rereadSave = await post("/bookku/records", reread, renewed);
    assert.equal(rereadSave.status, 200);
    assert.deepEqual((await rereadSave.json()).rewards, []);
    const afterReread = await mixedProgress();
    assert.equal(afterReread.item.current_page, 30);
    assert.equal(afterReread.pages(reread.id).pages_read, 0);
    assert.deepEqual(afterReread.pages(reread.id).page_ranges, [[6, 15]]);
    assert.equal((await post("/bookku/records", remaining, renewed)).status, 200);
    const finishedMixed = await mixedProgress();
    assert.equal(finishedMixed.item.current_page, 100);
    assert.equal(finishedMixed.item.range_completed_on, today);
    assert.deepEqual(finishedMixed.pages(remaining.id).page_ranges, [[31, 100]]);
    assert.equal((await post("/bookku/records", { ...overlap, edit: true, readOn: yesterday }, renewed)).status, 200);
    const backdated = await mixedProgress();
    assert.equal(backdated.pages(overlap.id).pages_read, 16);
    assert.equal(backdated.pages(cumulative.id).pages_read, 14);
    assert.equal(backdated.pages(remaining.id).pages_read, 70);
    assert.equal((await post("/bookku/records", { ...overlap, edit: true, pageRanges: [[15, 25]] }, renewed)).status, 200);
    const shortened = await mixedProgress();
    assert.equal(shortened.item.current_page, 95);
    assert.equal(shortened.item.range_completed_on, null);
    assert.equal((await post("/bookku/records", { id: randomUUID(), book: mixedBook, readOn: today,
      pageRanges: [[20, 35]] }, renewed)).status, 200);
    const restored = await mixedProgress();
    assert.equal(restored.item.current_page, 100);
    assert.equal(restored.item.range_completed_on, today);
    assert.equal(restored.pages(remaining.id).pages_read, 70);

    const deleteRange = { book: mixedBook, id: remaining.id };
    assert.equal((await post("/bookku/records/remove", deleteRange, other)).status, 404);
    assert.equal((await post("/bookku/records/remove", deleteRange, renewed)).status, 204);
    const afterRangeRemoval = await mixedProgress();
    assert.equal(afterRangeRemoval.item.current_page, 35);
    assert.equal(afterRangeRemoval.item.range_completed_on, null);
    assert.equal((await post("/bookku/records/remove", deleteRange, renewed)).status, 404);

    const collectionBook = randomUUID();
    assert.equal((await post("/bookku/books", { id: collectionBook, title: "컨셉 기록", pages: 100 }, other)).status, 201);
    const collectionCatalog = (await (await get("/bookku", other)).json()).furniture.filter((item: { collection: string | null }) => item.collection);
    assert.equal(collectionCatalog.length, 108);
    const locked = await post("/bookku/furniture/buy", { item: "collection-emerald-rug" }, other);
    assert.equal((await locked.json()).error.code, "COLLECTION_REWARD");
    await pool.query("DELETE FROM attendance_rewards WHERE user_id = $1 AND day = $2", [otherUser.id, today]);
    await pool.query(`INSERT INTO attendance_rewards (user_id, day)
      SELECT $1, $2::date - n FROM generate_series(3, 9) AS n ON CONFLICT DO NOTHING`, [otherUser.id, today]);
    const saveCollection = async (details: object) => {
      const saved = await post("/bookku/records", { book: collectionBook, id: randomUUID(), readOn: today, ...details }, other);
      assert.equal(saved.status, 200, saved.ok ? undefined : await saved.text());
      return saved.json();
    };
    const advanceCollectionDay = () => pool.query(`UPDATE furniture_concept_progress SET
      awarded_on = LEAST(awarded_on, $2::date), activity_day = $2 WHERE user_id = $1`, [otherUser.id, yesterday]);
    const collectionState = async () => (await (await get("/bookku", other)).json()).collection;
    assert.equal((await (await get("/bookku", other)).json()).earnedDays, 9);
    assert.equal((await saveCollection({ pageRanges: [[1, 1]] })).furnitureReward.id, "collection-emerald-rug");
    assert.equal((await saveCollection({ text: "오늘 두 번째 기록" })).furnitureReward, undefined);
    assert.equal((await collectionState()).awardedToday, true);
    await advanceCollectionDay();
    assert.equal((await saveCollection({ pageRanges: [[2, 2]] })).furnitureReward, undefined);
    assert.equal((await saveCollection({ pageRanges: [[3, 3]] })).furnitureReward, undefined);
    assert.equal((await collectionState()).steps, 1);
    await advanceCollectionDay();
    await saveCollection({ pageRanges: [[4, 4]] });
    assert.equal((await collectionState()).steps, 2);
    await advanceCollectionDay();
    assert.equal((await saveCollection({ pageRanges: [[5, 5]] })).furnitureReward.id, "collection-emerald-table");
    await advanceCollectionDay();
    assert.equal((await saveCollection({ text: "오늘의 감상" })).furnitureReward.id, "collection-emerald-shelf");
    for (const category of ["sofa", "wall", "floor", "awning", "signboard", "decor"]) {
      await advanceCollectionDay();
      assert.equal((await saveCollection({ text: "다음 감상" })).furnitureReward.id, `collection-emerald-${category}`);
    }
    assert.equal((await collectionState()).nextPosition, 10);
    assert.equal((await saveCollection({ text: "같은 날 알라딘에는 반영되지 않아요" })).furnitureReward, undefined);
    await advanceCollectionDay();
    assert.equal((await saveCollection({ text: "알라딘 첫 감상" })).furnitureReward.id, "collection-aladdin-rug");
    assert.equal((await post("/bookku/furniture/apply", { item: "collection-aladdin-rug" }, other)).status, 204);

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
