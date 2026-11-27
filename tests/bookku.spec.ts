import { randomUUID } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { devices, expect, test } from "@playwright/test";

test.use({ ...devices["iPhone 13"], defaultBrowserType: "chromium", reducedMotion: "reduce" });

test("separates the home display from the finished-book shelves", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route("**/api/features", (route) => route.fulfill({ json: { auth: true } }));
  await page.route("**/api/auth/me", (route) => route.fulfill({
    json: { user: { id: "reader", email: "reader@example.com", display_name: "Reader", role: "user" } },
  }));
  await page.route("**/api/bookku/visit", (route) => route.fulfill({ json: {} }));
  const books = Array.from({ length: 20 }, (_, index) => ({
    id: `shelf-${index}`, title: `책 ${index + 1}`, author: "작가",
    total_pages: 40, current_page: index === 19 ? 5 : 40,
    created_at: "2026-11-23T15:00:00Z", featured_slot: index === 0 ? 1 : null, featured_reason: "",
  }));
  await page.route("**/api/bookku/exhibitions", (route) => route.fulfill({
    json: { exhibitions: [{ id: "1", archived_at: "2026-11-25T00:00:00Z",
      books: [{ title: "지난 추천 책", author: "작가", reason: "그림이 재미있어요." }] }], next: null },
  }));
  let shelfId = "shelf-purple";
  await page.route("**/api/bookku", (route) => route.fulfill({
    json: { books, records: [], furniture: [], room: { shelf: shelfId, ornament: "light-basic" }, coins: 0, earnedDays: 0 },
  }));
  await page.route("**/api/bookku/featured", (route) => {
    const selection = route.request().postDataJSON();
    if (selection.book === null) {
      expect(selection).toEqual({ slot: 6, book: null });
      books[1].featured_slot = null;
    } else {
      expect(selection).toEqual({ slot: 6, book: "shelf-1" });
      books[1].featured_slot = 6;
    }
    return route.fulfill({ status: 204 });
  });

  await page.goto("/");
  const room = page.getByRole("region", { name: "북카페 책장" });
  const shelf = room.locator(".bk-home-shelf");
  await expect(room.locator(".bk-room-art-plant")).toHaveCount(0);
  await expect(room.locator(".bk-room-art-light")).toBeVisible();
  await expect.poll(() => room.evaluate((element) => {
    const roomBounds = element.getBoundingClientRect();
    const shell = element.closest(".bk-shell")!.getBoundingClientRect();
    const navigation = element.closest(".bk-shell")!.querySelector(".bk-nav")!.getBoundingClientRect();
    return Math.max(shell.left - roomBounds.left, roomBounds.right - shell.right, roomBounds.bottom - navigation.top);
  })).toBeLessThan(1);
  const shelfArt = () => shelf.evaluate((element) => getComputedStyle(element).backgroundImage);
  const expectArrowsCentered = async () => {
    const shelfBounds = (await shelf.boundingBox())!;
    for (const name of ["이전 책장", "다음 책장"]) {
      const arrow = room.getByRole("button", { name });
      await expect(arrow).toBeVisible();
      const bounds = (await arrow.boundingBox())!;
      expect(Math.abs(bounds.y + bounds.height / 2 - (shelfBounds.y + shelfBounds.height / 2))).toBeLessThan(1);
    }
  };
  await expect.poll(shelfArt).toMatch(/mint01(?:-[^/]+)?\.png/);
  await expectArrowsCentered();
  const displayLabel = room.locator(".bk-home-shelf").getByRole("heading", { name: "Reader의 추천도서" });
  await expect(displayLabel).toBeVisible();
  const signFontSize = await displayLabel.evaluate((element) => getComputedStyle(element).fontSize);
  const firstRow = room.getByRole("group", { name: "추천 책장 1단" });
  const rests = firstRow.locator("button.bk-home-add.bk-book-rest");
  await expect(rests).toHaveText(["+대표책추가", "+대표책추가"]);
  await expect(firstRow.getByRole("link", { name: "책 1, 100% 읽음" })).toBeVisible();
  await expect(firstRow.locator(".bk-cover strong")).toHaveCount(0);
  await expect(firstRow.getByText("책 보기")).toHaveCount(0);
  const editButtons = firstRow.getByRole("button", { name: /수정하기$/ });
  await expect(editButtons).toHaveCount(1);
  await expect(editButtons).toHaveAccessibleName("책 1 수정하기");
  const secondRow = room.getByRole("group", { name: "추천 책장 2단" });
  for (const slot of [4, 5, 6]) {
    await expect(secondRow.getByRole("button", { name: `대표 책 ${slot}번 추가` })).toBeVisible();
  }
  await expect(secondRow.getByRole("button", { name: /수정하기$/ })).toHaveCount(0);
  await expect(room.locator(".bk-home-spine")).toHaveCount(0);
  const table = await room.locator(".bk-room-art-table").boundingBox();
  await expect(room.getByRole("button", { name: "추천 카드" })).toHaveCount(0);
  await expect(room.getByRole("button", { name: "대표 책 변경" })).toHaveCount(0);
  await editButtons.click();
  const editPicker = page.getByRole("dialog", { name: "대표책 고르기" });
  await expect(editPicker.getByRole("combobox")).toHaveCount(0);
  const alreadyFeatured = editPicker.getByRole("button", { name: /^책 1 / });
  await expect(alreadyFeatured).toHaveAttribute("data-selected", "true");
  await alreadyFeatured.click();
  await expect(page.getByText("이미 대표책으로 지정된 책이에요. 다른 책을 골라 주세요.")).toBeVisible();
  await expect(editPicker).toBeVisible();
  await expect(editPicker.getByRole("button", { name: "뒤로", exact: true })).toHaveCount(0);
  await editPicker.getByRole("button", { name: "닫기", exact: true }).click();
  await expect(editPicker).toHaveCount(0);
  await secondRow.getByRole("button", { name: "대표 책 6번 추가" }).click();
  await expect(editPicker.getByRole("button", { name: "이 자리 비우기" })).toHaveCount(0);
  const search = editPicker.getByRole("searchbox");
  await search.fill("ㅊ 2");
  await expect(search).toHaveCSS("outline-style", "none");
  await expect(search).toHaveCSS("box-shadow", "none");
  await expect(editPicker.getByRole("button", { name: /^책 1 / })).toHaveCount(0);
  await editPicker.getByRole("button", { name: "검색어 지우기" }).click();
  await expect(search).toHaveValue("");
  await expect(search).toBeFocused();
  await search.fill("ㅊ 2");
  await editPicker.getByRole("button", { name: /^책 2 / }).click();
  await expect(editPicker).toHaveCount(0);
  await expect(secondRow.getByRole("link", { name: "책 2, 100% 읽음" })).toBeVisible();
  await expect(secondRow.getByRole("button", { name: "대표 책 6번 추가" })).toHaveCount(0);
  await secondRow.getByRole("button", { name: "책 2 수정하기" }).click();
  await editPicker.getByRole("button", { name: "이 자리 비우기" }).click();
  await expect(editPicker).toHaveCount(0);
  await expect(secondRow.getByRole("button", { name: "대표 책 6번 추가" })).toBeVisible();
  await expect(firstRow.getByRole("link", { name: "책 1, 100% 읽음" })).toBeVisible();
  await room.getByRole("button", { name: "지난 전시" }).click();
  const history = page.getByRole("dialog", { name: "지난 전시" });
  await history.locator("summary").click();
  await expect(history.getByText("그림이 재미있어요.")).toBeVisible();
  await page.keyboard.press("Escape");

  await room.evaluate((element) => {
    const emit = (type: string, clientX: number) => {
      const touch = new Touch({ identifier: 1, target: element, clientX, clientY: 200 });
      element.dispatchEvent(new TouchEvent(type, {
        bubbles: true, touches: type === "touchstart" ? [touch] : [], changedTouches: [touch],
      }));
    };
    emit("touchstart", 240);
    emit("touchend", 100);
  });
  await expect(room.getByText("완독 책장 · 1/2")).toBeVisible();
  await expectArrowsCentered();
  await expect.poll(shelfArt).toMatch(/mint02-unlit(?:-[^/]+)?\.webp/);
  const finishedLabel = room.getByRole("heading", { name: "Reader의 완독도서들" });
  await expect(finishedLabel).toBeVisible();
  await expect(finishedLabel).toHaveCSS("font-size", signFontSize);
  await expect(room.locator(".bk-shelf-lights, .bk-room-art-light")).toHaveCount(0);
  await expect(displayLabel).toHaveCount(0);
  await expect(room.locator(".bk-home-spine")).toHaveCount(18);
  for (const row of [1, 2, 3]) {
    await expect(room.getByRole("group", { name: `완독 책장 ${row}단` }).getByRole("link"))
      .toHaveText(Array.from({ length: 6 }, (_, index) => `책 ${(row - 1) * 6 + index + 1}`));
  }
  const spines = room.getByRole("group", { name: "완독 책장 1단" }).getByRole("link");
  const spineArt = await spines.evaluateAll((links) => links.map((link) => {
    const art = getComputedStyle(link, "::before");
    return { background: art.backgroundImage, filter: art.filter };
  }));
  expect(spineArt.every(({ background }) => background.includes("home-book-spine"))).toBe(true);
  expect(new Set(spineArt.map(({ filter }) => filter)).size).toBeGreaterThan(1);
  await expect(room.locator(".bk-home-shelf-row .bk-book-rest")).toHaveCount(0);
  await expect(room.getByRole("button", { name: "추천 카드" })).toHaveCount(0);
  await expect(room.getByRole("link", { name: "책 1", exact: true })).toBeVisible();
  await expect(room.getByRole("link", { name: "책 2", exact: true })).toBeVisible();
  await expect(room.getByRole("button", { name: "대표 책 변경" })).toHaveCount(0);
  expect(await room.locator(".bk-room-art-table").boundingBox()).toEqual(table);

  await room.getByRole("button", { name: "다음 책장" }).click();
  await expect(room.getByText("완독 책장 · 2/2")).toBeVisible();
  await expect.poll(shelfArt).toMatch(/mint02-unlit(?:-[^/]+)?\.webp/);
  await expect(room.locator(".bk-home-spine")).toHaveCount(1);
  await expect(room.getByRole("group", { name: "완독 책장 1단" }).getByRole("link")).toHaveText(["책 19"]);
  await room.getByRole("link", { name: "책 19", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "책 이야기" })).toBeVisible();

  shelfId = "shelf-basic";
  await page.goto("/");
  await expect(room.locator(".bk-shelf-lights img")).toHaveCount(6);
  await room.getByRole("button", { name: "이전 책장" }).click();
  await expect(room.getByRole("heading", { name: "Reader의 완독도서들" })).toBeVisible();
  await expect(room.locator(".bk-shelf-lights, .bk-room-art-light")).toHaveCount(0);
  await expect(room.getByRole("group", { name: "완독 책장 1단" }).getByRole("link")).toHaveText(["책 19"]);
});

test("opens the book story over its source and links to the reading form", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await page.route("**/api/features", (route) => route.fulfill({ json: { auth: true } }));
  await page.route("**/api/auth/me", (route) => route.fulfill({
    json: { user: { id: "reader", email: "reader@example.com", display_name: "Reader", role: "user" } },
  }));
  await page.route("**/api/bookku/visit", (route) => route.fulfill({ json: {} }));
  let review = "";
  await page.route("**/api/bookku/records", (route) => {
    review = route.request().postDataJSON().text;
    return route.fulfill({ json: {} });
  });
  await page.route("**/api/bookku", (route) => route.fulfill({
    json: {
      books: [{ id: "story", title: "달빛 도서관", author: "정민주", total_pages: 40, current_page: 10,
        created_at: "2026-11-23T15:00:00Z", featured_slot: 1 }],
      records: review ? [{ id: "review", book_id: "story", day: "2026-11-24",
        last_page: null, pages_read: 0, text: review }] : [],
      furniture: [], room: {}, coins: 0, earnedDays: 0,
    },
  }));

  await page.goto("/");
  const story = page.getByRole("dialog", { name: "책 이야기" });
  await page.getByRole("link", { name: "내 책장" }).click();
  await page.getByRole("button", { name: "읽는 중", exact: true }).click();
  const book = page.getByRole("link", { name: "달빛 도서관", exact: true });
  await book.click();
  await expect(story.getByText("25% 읽는 중")).toBeVisible();
  await expect(story.getByLabel("독서 진행률")).toHaveAttribute("value", "10");
  await expect(story.getByText("2026. 11. 24. 시작")).toBeVisible();
  await expect(story.getByText("아직 작성된 독서감상이 없어요")).toBeVisible();
  await story.getByRole("button", { name: "대표 책 변경" }).click();
  const picker = page.getByRole("dialog", { name: "대표책 고르기" });
  await expect(picker).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(picker).toHaveCount(0);
  await expect(story).toBeVisible();
  await page.goBack();
  await expect(story).toHaveCount(0);
  await expect(page.getByRole("button", { name: "읽는 중", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(book).toBeFocused();

  await book.click();
  await story.getByRole("link", { name: "감상 남기기" }).click();
  await expect(page).toHaveURL(/\/record\/story\?mode=reflection$/);
  await expect(story).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "독서 기록하기" })).toBeVisible();

  await page.getByLabel("책을 읽고 어떤 느낌이 들었나요?").fill("달빛이 기억에 남아요.");
  await page.getByRole("button", { name: "독서 일기 저장하기" }).click();
  await expect(story.getByText("1편 기록됨")).toBeVisible();
  await expect(story.getByText("달빛이 기억에 남아요.")).toBeVisible();

  await page.goto("/books/story");
  await story.getByRole("button", { name: "닫기", exact: true }).click();
  await expect(page).toHaveURL(/\/books$/);
  await expect(story).toHaveCount(0);
});

test("opens a book picker modal and shows bottom navigation on the review page", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 560 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.route("**/api/features", (route) => route.fulfill({ json: { auth: true } }));
  await page.route("**/api/auth/me", (route) => route.fulfill({
    json: { user: { id: "reader", email: "reader@example.com", display_name: "Reader", role: "user" } },
  }));
  await page.route("**/api/bookku/visit", (route) => route.fulfill({ json: {} }));
  await page.route("**/api/bookku", (route) => route.fulfill({
    json: {
      books: [
        { id: "book", title: "달빛 도서관", author: "정민주", total_pages: 56, current_page: 0 },
        { id: "finished", title: "별빛 도서관", author: "이수호", total_pages: 40, current_page: 40 },
      ],
      records: [], furniture: [], room: {}, coins: 0, earnedDays: 0,
    },
  }));

  await page.goto("/", { waitUntil: "domcontentloaded" });
  await page.addStyleTag({ content: ".bk-shell { width: 320px; margin-inline: 2px auto; }" });
  await page.getByRole("link", { name: "오늘도 책 읽기" }).click();
  const picker = page.getByRole("dialog", { name: "오늘 읽은 책 고르기" });
  const nav = page.getByRole("navigation", { name: "주 메뉴" });
  await expect(picker).toBeVisible();
  await picker.getByRole("button", { name: "닫기", exact: true }).click();
  await expect(picker).toHaveCount(0);
  await page.getByRole("link", { name: "오늘도 책 읽기" }).click();
  await expect(picker.getByText("총 2권")).toBeVisible();
  const filters = picker.getByRole("group", { name: "독서 상태" });
  await expect.poll(() => filters.evaluate((element) =>
    element.scrollWidth <= element.clientWidth &&
    new Set(Array.from(element.children, (button) => button.getBoundingClientRect().top)).size === 1 &&
    Math.abs(element.getBoundingClientRect().right - element.lastElementChild!.getBoundingClientRect().right
      - Number.parseFloat(getComputedStyle(element).paddingRight) - Number.parseFloat(getComputedStyle(element).borderRightWidth)) < 1
  )).toBe(true);
  const hint = picker.getByText("책을 고르면 쪽수와 생각을 남길 수 있어요.");
  await expect(hint).toBeVisible();
  await expect.poll(() => hint.evaluate((element) =>
    element.scrollWidth <= element.clientWidth &&
    element.clientHeight <= Math.ceil(Number.parseFloat(getComputedStyle(element).lineHeight))
  )).toBe(true);
  await filters.getByRole("button", { name: "완독한 책 (1)" }).click();
  await expect(picker.getByRole("link", { name: /별빛 도서관.*완독 축하/ })).toBeVisible();
  await expect(picker.getByRole("link", { name: /달빛 도서관/ })).toHaveCount(0);
  await filters.getByRole("button", { name: "전체 (2)" }).click();
  await picker.getByRole("textbox", { name: "책 제목이나 저자 검색" }).fill("정민주");
  await expect(picker.getByRole("link", { name: /달빛 도서관.*0%/ })).toBeVisible();
  await expect(picker.getByRole("link", { name: /별빛 도서관/ })).toHaveCount(0);
  await picker.getByRole("button", { name: "검색어 지우기" }).click();
  await expect(picker.getByRole("link")).toHaveCount(2);
  await picker.getByRole("button", { name: /새 책 등록하고 기록하기/ }).click();
  await expect(page.getByRole("dialog", { name: "새 책 등록하기" })).toBeVisible();
  await page.keyboard.press("Escape");
  await picker.getByRole("link", { name: /달빛 도서관/ }).click();
  await expect(page).toHaveURL(/\/record\/book$/);
  await expect(page.getByRole("heading", { name: "독서 기록하기" })).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(nav).toBeInViewport({ ratio: 1 });
  const save = page.getByRole("button", { name: "독서 일기 저장하기" });
  await save.scrollIntoViewIfNeeded();
  await expect(save).toBeInViewport({ ratio: 1 });
  const note = page.getByLabel("책을 읽고 어떤 느낌이 들었나요?");
  await note.fill("달빛이 기억에 남아요.");
  await page.getByRole("button", { name: "그림 그리기" }).click();
  const drawing = page.getByRole("dialog", { name: "그림 그리기" });
  await expect(drawing.getByText("달빛 도서관")).toBeVisible();
  await expect(drawing.getByLabel("그림 그리기 도화지")).toBeVisible();
  await expect(drawing.getByRole("heading", { name: "그림 그리기" })).toBeVisible();
  await expect(drawing).toBeInViewport({ ratio: 1 });
  const sheetBounds = (await drawing.boundingBox())!;
  expect(sheetBounds.y).toBeGreaterThan(0);
  expect(sheetBounds.y + sheetBounds.height).toBeCloseTo(560, 0);
  const drawingBack = drawing.getByRole("button", { name: "뒤로", exact: true });
  await expect(drawingBack.locator(".bk-back-arrow")).toBeVisible();
  await expect(drawingBack.locator(".bk-back-arrow")).toHaveCSS("border-left-width", "2px");
  await expect(drawingBack).toHaveCSS("border-top-left-radius", "8.8px");
  await drawingBack.click();
  await expect(drawing).toBeHidden();
  await expect(page).toHaveURL(/\/record\/book$/);
  await expect(note).toHaveValue("달빛이 기억에 남아요.");
  await page.getByRole("button", { name: "그림 그리기" }).click();
  await drawing.getByRole("button", { name: "스티커", exact: true }).click();
  const stickers = drawing.getByRole("region", { name: "스티커 고르기" });
  await expect(stickers.getByRole("button")).toHaveCount(20);
  const sketchCanvas = drawing.locator("canvas");
  const snapshot = () => sketchCanvas.evaluate((canvas) => (canvas as HTMLCanvasElement).toDataURL());
  const blank = await snapshot();
  await stickers.getByRole("button", { name: "책", exact: true }).click();
  await drawing.getByLabel("그림 그리기 도화지").click({ position: { x: 60, y: 60 } });
  await expect.poll(snapshot).not.toBe(blank);
  const withSticker = await snapshot();
  await drawing.getByRole("button", { name: "실행 취소" }).click();
  await expect.poll(snapshot).toBe(blank);
  await drawing.getByRole("button", { name: "다시 실행" }).click();
  await expect.poll(snapshot).toBe(withSticker);
  const chooser = page.waitForEvent("filechooser");
  await drawing.getByRole("button", { name: "스케치 불러오기" }).click();
  await (await chooser).setFiles("frontend/public/icons/icon-192.png");
  await expect.poll(snapshot).not.toBe(withSticker);
  const imported = await snapshot();
  await drawing.getByRole("button", { name: "실행 취소" }).click();
  await expect.poll(snapshot).toBe(withSticker);
  await drawing.getByRole("button", { name: "다시 실행" }).click();
  await expect.poll(snapshot).toBe(imported);
  await drawing.getByRole("button", { name: "그림 첨부하기" }).click();
  await expect(drawing).toBeHidden();
  await expect(page.getByAltText("첨부 그림")).toBeVisible();
  await expect(note).toHaveValue("달빛이 기억에 남아요.");
  await expect(nav).toBeInViewport({ ratio: 1 });
  await page.getByRole("button", { name: "뒤로", exact: true }).click();
  await expect(page).toHaveURL(/\/record$/);
  await expect(picker).toBeVisible();
  await picker.getByRole("button", { name: "뒤로", exact: true }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("button", { name: "뒤로", exact: true })).toHaveCount(0);
  await nav.getByRole("link", { name: "기록하기" }).click();
  await expect(picker).toBeVisible();
  await expect(page.getByRole("button", { name: "뒤로", exact: true })).toHaveCount(0);
  await picker.getByRole("button", { name: "닫기" }).click();
  await nav.getByRole("link", { name: "내 책장" }).click();
  await expect(page).toHaveURL(/\/books$/);
  await expect(page.getByRole("button", { name: "뒤로", exact: true })).toHaveCount(0);
  await nav.getByRole("link", { name: "꾸미기" }).click();
  await expect(page.getByRole("button", { name: "뒤로", exact: true })).toHaveCount(0);
  await page.getByRole("link", { name: "상점", exact: true }).click();
  await page.getByRole("button", { name: "뒤로", exact: true }).click();
  await expect(page).toHaveURL(/\/decorate$/);
  await nav.getByRole("link", { name: "내 기록" }).click();
  await expect(page.getByRole("button", { name: "뒤로", exact: true })).toHaveCount(0);
});

test("adds a book in a modal without leaving the bookshelf", async ({ page }) => {
  const user = { id: "reader", email: "reader@example.com", display_name: "Reader", role: "user" };
  const books: object[] = [];
  await page.route("**/api/features", (route) => route.fulfill({ json: { auth: true } }));
  await page.route("**/api/auth/me", (route) => route.fulfill({ json: { user } }));
  await page.route("**/api/bookku/visit", (route) => route.fulfill({ json: {} }));
  await page.route("**/api/bookku", (route) => route.fulfill({
    json: { books, records: [], furniture: [], room: {}, coins: 0, earnedDays: 0 },
  }));
  await page.route("**/api/bookku/books", (route) => {
    const { id, title, author, pages } = route.request().postDataJSON();
    books.push({ id, title, author, total_pages: pages, current_page: 0, cover_id: null });
    return route.fulfill({ json: {} });
  });

  await page.goto("/books");
  const add = page.getByRole("button", { name: "1번 빈 칸에 책 추가", exact: true });
  const dialog = page.getByRole("dialog", { name: "새 책 등록하기" });
  await add.click();
  await expect(dialog).toBeVisible();
  await expect(page).toHaveURL(/\/books$/);
  await expect(dialog.getByRole("button", { name: "뒤로", exact: true })).toHaveCount(0);
  await dialog.getByRole("button", { name: "닫기", exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(add).toBeFocused();

  await add.click();
  await dialog.getByLabel("책 제목").fill("별빛 도서관");
  await dialog.getByLabel("전체 쪽수").fill("80");
  await dialog.getByRole("button", { name: "책 등록하기" }).click();
  await expect(dialog).toBeHidden();
  await expect(page).toHaveURL(/\/books$/);
  await expect(page.getByRole("link", { name: /별빛 도서관/ })).toBeVisible();
});

test("opens the cafe editor before the shop and saves an owned furniture preview", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  const shelves = [
    { id: "shelf-basic", name: "기본 원목", owned: true, price: 0 },
    { id: "shelf-pink", name: "딸기 핑크", owned: true, price: 30 },
    { id: "shelf-green", name: "민트 구름", owned: false, price: 30 },
    { id: "shelf-blue", name: "무지개", owned: false, price: 40 },
    { id: "shelf-purple", name: "별빛", owned: false, price: 0, attendance_required: 30 },
    { id: "shelf-violet", name: "보라 책장", owned: false, price: 180 },
  ].map((item) => ({ category: "shelf", color: "#d78d71", attendance_required: 0, ...item }));
  const furniture = [...shelves, {
    id: "table-basic", name: "원목 테이블", category: "table", color: "#ead5bc", owned: true, price: 0, attendance_required: 0,
  }, {
    id: "awning-basic", name: "기본 어닝", category: "awning", color: "#ead5bc", owned: true, price: 0, attendance_required: 0,
  }, {
    id: "ornament-cat", name: "고양이 소품", category: "ornament", color: "#ead5bc", owned: true, price: 60, attendance_required: 0,
  }, {
    id: "light-basic", name: "따뜻한 조명", category: "ornament", color: "#f8cf7f", owned: true, price: 60, attendance_required: 0,
  }, {
    id: "plant-basic", name: "작은 초록 화분", category: "plant", color: "#789650", owned: true, price: 60, attendance_required: 0,
  }];
  const room: Record<string, string> = { shelf: "shelf-basic", table: "table-honey", ornament: "ornament-cat" };
  const roomPositions: Record<string, { x: number; y: number; scale?: number }> = {};
  const roomHidden = new Set<string>();
  await page.route("**/api/features", (route) => route.fulfill({ json: { auth: true } }));
  await page.route("**/api/auth/me", (route) => route.fulfill({
    json: { user: { id: "reader", email: "reader@example.com", display_name: "Reader", role: "user" } },
  }));
  await page.route("**/api/bookku/visit", (route) => route.fulfill({ json: {} }));
  await page.route("**/api/bookku", (route) => route.fulfill({
    json: { books: [], records: [], furniture, room, roomPositions, roomHidden: [...roomHidden], coins: 100, earnedDays: 0 },
  }));
  await page.route("**/api/bookku/furniture/apply", (route) => {
    const { changes, reset } = route.request().postDataJSON() as {
      changes: { item: string; position?: { x: number; y: number; scale?: number }; visible: boolean }[];
      reset?: boolean;
    };
    if (reset) {
      for (const category of Object.keys(room)) delete room[category];
      for (const category of Object.keys(roomPositions)) delete roomPositions[category];
      roomHidden.clear();
    }
    for (const { item: itemId, position, visible } of changes) {
      const item = furniture.find(({ id }) => id === itemId);
      if (!item) return route.fulfill({ status: 404 });
      if (visible === false) {
        roomHidden.add(item.category);
        delete room[item.category];
      } else {
        roomHidden.delete(item.category);
        room[item.category] = item.id;
      }
      if (position) roomPositions[item.category] = position;
    }
    return route.fulfill({ status: 204 });
  });

  await page.goto("/");
  const homeRoom = page.locator(".bk-home-room");
  await expect(homeRoom).toBeVisible();
  const homeCafe = await homeRoom.locator(".bk-cafe.bk-wall-pattern").boundingBox();
  const homeButton = await homeRoom.locator(".bk-room-reading-button").boundingBox();
  const homeFrame = await page.locator(".bk-home-scene-frame").boundingBox();
  const homeNav = await page.getByRole("navigation").boundingBox();
  if (!homeCafe || !homeButton || !homeFrame || !homeNav) throw new Error("Home cafe layout is missing");
  expect(homeFrame.y + homeFrame.height).toBeCloseTo(homeNav.y, 0);
  const bookCenters = await homeRoom.locator('.bk-home-shelf-row[data-rail="1"] .bk-home-slot').evaluateAll((slots) =>
    slots.map((slot) => {
      const { x, width } = slot.getBoundingClientRect();
      return x + width / 2;
    }));
  const lightCenters = await homeRoom.locator(".bk-shelf-light img").evaluateAll((lights) =>
    lights.map((light) => {
      const { x, width } = light.getBoundingClientRect();
      return x + width / 2;
    }));
  expect(bookCenters).toHaveLength(3);
  expect(lightCenters).toHaveLength(6);
  lightCenters.forEach((center, index) => expect(center).toBeCloseTo(bookCenters[index % 3], 0));
  await expect(homeRoom.locator(".bk-room-art-plant, .bk-room-art-light")).toHaveCount(0);
  await page.getByRole("navigation").getByRole("link", { name: "꾸미기" }).click();
  await expect(page).toHaveURL(/\/decorate$/);
  await expect(page.getByRole("heading", { name: "북카페 꾸미기", exact: true })).toBeVisible();
  const roomPreview = page.locator(".bk-editor-scene");
  await expect(async () => {
    const previewCafe = await roomPreview.locator(".bk-cafe.bk-wall-pattern").boundingBox();
    const previewButton = await roomPreview.locator(".bk-editor-save").boundingBox();
    if (!previewCafe || !previewButton) throw new Error("Preview cafe or save button is missing");
    expect(previewCafe.height / previewCafe.width).toBeCloseTo(homeCafe.height / homeCafe.width, 3);
    expect((previewCafe.y + previewCafe.height - previewButton.y - previewButton.height) / previewCafe.width)
      .toBeCloseTo((homeFrame.y + homeFrame.height - homeButton.y - homeButton.height) / homeCafe.width, 3);
  }).toPass({ timeout: 5000 });
  await expect(roomPreview.locator(".bk-shelf-lights img")).toHaveCount(6);
  await expect(roomPreview.locator(".bk-shelf-lights img").first()).toHaveAttribute("src", /light01(?:-[^/]+)?\.png/);
  await expect(roomPreview.getByText("오늘도 책 읽기")).toHaveCount(0);
  await expect(roomPreview.locator(".bk-room-art-plant, .bk-room-art-light")).toHaveCount(0);
  await expect(roomPreview.locator(".bk-room-trim-awning")).toHaveAttribute("src", /\/room\/awning\.webp/);
  await expect(roomPreview.locator(".bk-room-trim-signboard")).toHaveAttribute("src", /\/room\/sign\.webp/);
  await expect(page.getByRole("button", { name: "별빛", exact: true })).toHaveCount(0);
  await expect(page.locator(".bk-decorate-controls")).toHaveCount(0);
  const editorCategories = page.getByRole("group", { name: "가구 종류" });
  await expect(editorCategories.getByRole("button", { name: "버튼", exact: true })).toHaveCount(1);
  await expect(editorCategories.getByRole("button", { name: "책장", exact: true }).locator("img")).toBeVisible();
  await expect(editorCategories.locator(".bk-category-scroll-track")).toBeVisible();
  await expect(editorCategories.getByRole("button", { name: "다음 가구 종류" })).toBeEnabled();
  await editorCategories.getByRole("button", { name: "소파", exact: true }).click();
  await expect(page.getByRole("heading", { name: "보유한 가구", exact: true })).toHaveCount(0);
  await expect(page.locator(".bk-editor-items")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "지금 모습 저장하기" })).toBeDisabled();
  await editorCategories.getByRole("button", { name: "책장", exact: true }).click();
  const shelfImage = page.locator(".bk-room-shelf");
  await expect(shelfImage).toHaveCSS("background-image", /basic01/);
  await page.getByRole("button", { name: "딸기 핑크", exact: true }).click();
  await expect(shelfImage).toHaveCSS("background-image", /pink01/);
  await page.getByRole("link", { name: "상점", exact: true }).click();
  await expect(page).toHaveURL(/\/decorate\/shop$/);
  await expect(page.getByRole("button", { name: "구매하기", exact: true })).toHaveCount(1);
  const shelfProducts = page.locator(".bk-shop-grid article");
  await expect(shelfProducts.getByRole("heading")).toHaveText(["기본 원목", "무지개", "딸기 핑크", "보라 책장"]);
  const shelfArt = [/basic02/, /blue02/, /pink02/, /purple02/];
  for (const [index, product] of (await shelfProducts.all()).entries()) {
    await expect(product.locator(".bk-furniture-art")).toHaveAttribute("src", shelfArt[index]);
  }
  const pinkShelf = (await shelfProducts.nth(2).boundingBox())!;
  const violetShelf = (await shelfProducts.nth(3).boundingBox())!;
  expect(violetShelf.y).toBe(pinkShelf.y);
  expect(violetShelf.x).toBeGreaterThan(pinkShelf.x);
  const rewardBanner = page.locator(".bk-product-reward:has(+ .bk-shop-decorate)");
  await expect(rewardBanner.getByRole("heading")).toHaveText("별빛");
  await expect(rewardBanner.locator(".bk-furniture-art")).toHaveAttribute("src", /mint02/);
  const categories = page.getByRole("group", { name: "가구 종류" });
  await expect(categories.getByRole("button", { name: "버튼", exact: true })).toHaveCount(0);
  const previousCategory = categories.getByRole("button", { name: "이전 가구 종류" });
  const nextCategory = categories.getByRole("button", { name: "다음 가구 종류" });
  const scrollTrack = categories.locator(".bk-category-scroll-track");
  await expect(previousCategory).toBeDisabled();
  await expect(nextCategory).toBeEnabled();
  await expect(scrollTrack).toHaveCSS("--scroll-position", "0%");
  await expect(categories.getByRole("button", { name: "책장", exact: true })).toHaveAttribute("aria-pressed", "true");
  await nextCategory.click();
  await expect(previousCategory).toBeEnabled();
  await categories.getByRole("button", { name: "소품", exact: true }).click();
  await expect(nextCategory).toBeDisabled();
  await expect(scrollTrack).toHaveCSS("--scroll-position", "100%");
  await expect(categories.getByRole("button", { name: "소품", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(rewardBanner).toBeVisible();
  const decorateLink = page.getByRole("link", { name: "내 북카페 꾸미기", exact: true });
  const bannerBounds = (await rewardBanner.boundingBox())!;
  const decorateBounds = (await decorateLink.boundingBox())!;
  expect(decorateBounds.x).toBe(bannerBounds.x);
  expect(decorateBounds.width).toBe(bannerBounds.width);
  const decorateBrush = decorateLink.locator("img");
  await expect(decorateBrush).toHaveCSS("animation-name", "none");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await expect(decorateBrush).toHaveCSS("animation-name", "bk-shop-brush-sweep");
  await page.locator(".bk-nav a").first().focus();
  await page.keyboard.press("Shift+Tab");
  await expect(decorateLink).toBeFocused();
  await expect(decorateBrush).toHaveCSS("animation-name", "bk-shop-brush-preview");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await decorateLink.click();
  await expect(page).toHaveURL(/\/decorate$/);
  await page.getByRole("link", { name: "상점", exact: true }).click();
  await page.getByRole("article").filter({ hasText: "딸기 핑크" }).getByRole("link", { name: "미리보기" }).click();
  await expect(page).toHaveURL(/\/decorate$/);
  await expect(shelfImage).toHaveCSS("background-image", /pink01/);
  const saved = page.waitForResponse("**/api/bookku/furniture/apply");
  await page.getByRole("button", { name: "지금 모습 저장하기" }).click();
  expect((await saved).status()).toBe(204);
  expect(room.shelf).toBe("shelf-pink");
  await page.reload();
  await expect(shelfImage).toHaveCSS("background-image", /pink01/);

  await page.getByRole("link", { name: "상점", exact: true }).click();
  await page.getByRole("button", { name: "어닝", exact: true }).click();
  await page.getByRole("article").filter({ hasText: "기본 어닝" }).getByRole("link", { name: "미리보기" }).click();
  const awning = page.locator(".bk-room-trim-awning");
  await expect(awning).toBeVisible();
  await expect(awning).toHaveJSProperty("complete", true);
  await page.getByRole("button", { name: "지금 모습 저장하기" }).click();
  await expect(page.getByText("북카페를 꾸몄어요.")).toBeVisible();
  await page.getByRole("link", { name: "상점", exact: true }).click();
  await page.getByRole("link", { name: "내 북카페로", exact: true }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(awning).toBeVisible();
  await expect(awning).toHaveAttribute("src", /awning-basic/);
  await expect(page.locator(".bk-home-shelf")).toHaveCSS("background-image", /pink01/);
  await page.getByRole("navigation").getByRole("link", { name: "꾸미기" }).click();
  await editorCategories.getByRole("button", { name: "테이블", exact: true }).click();
  await page.getByRole("button", { name: "원목 테이블", exact: true }).click();
  const table = roomPreview.locator('.bk-room-art-table[data-furniture="table-basic"]');
  await expect(table).toBeVisible();
  await table.scrollIntoViewIfNeeded();
  const box = await table.boundingBox();
  if (!box) throw new Error("Table preview is missing");
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 25, box.y + box.height / 2 - 20);
  await page.mouse.up();
  await expect(table).not.toHaveCSS("translate", "0px");
  await page.getByRole("button", { name: "지금 모습 저장하기" }).click();
  await expect.poll(() => roomPositions.table?.x).toBeGreaterThan(0);
  await page.goto("/");
  await expect(page.locator(".bk-home-room .bk-room-art-table")).not.toHaveCSS("translate", "0px");
  await page.getByRole("navigation").getByRole("link", { name: "꾸미기" }).click();
  await table.click();
  await expect(roomPreview).toHaveAttribute("data-moving-category", "table");
  const firstPosition = roomPositions.table.x;
  const placedBox = await table.boundingBox();
  if (!placedBox) throw new Error("Placed table preview is missing");
  const touch = await page.context().newCDPSession(page);
  const touchPoint = { x: placedBox.x + placedBox.width / 2, y: placedBox.y + placedBox.height / 2 };
  await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [touchPoint] });
  await touch.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ ...touchPoint, x: touchPoint.x + 16 }] });
  await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await touch.detach();
  await roomPreview.press("ArrowRight");
  const resizeHandle = roomPreview.getByRole("slider", { name: "원목 테이블 크기 조절" });
  await resizeHandle.scrollIntoViewIfNeeded();
  const handleBox = await resizeHandle.boundingBox();
  if (!handleBox) throw new Error("Corner resize handle is missing");
  const handleX = handleBox.x + handleBox.width / 2;
  const handleY = handleBox.y + handleBox.height / 2;
  await page.mouse.move(handleX, handleY);
  await page.mouse.down();
  await page.mouse.move(handleX - 80, handleY - 80);
  await page.mouse.up();
  await expect(table).toHaveCSS("scale", "0.5");
  await resizeHandle.press("ArrowRight");
  await expect(table).toHaveCSS("scale", "0.55");
  await editorCategories.getByRole("button", { name: "소품", exact: true }).click();
  await page.getByRole("button", { name: "고양이 소품", exact: true }).click();
  await expect(roomPreview.locator(".bk-room-art-ornament")).toHaveCount(0);
  await expect(table).toBeVisible();
  const relativePlacement = (element: Element) => {
    const scene = element.closest(".bk-room-interior")!.getBoundingClientRect();
    const item = element.getBoundingClientRect();
    return [item.x - scene.x, item.y - scene.y, item.width, item.height].map((value) => value / scene.width);
  };
  const sharedRoomElements = [".bk-room-shelf", ".bk-room-art-table", ".bk-room-art-decor", ".bk-room-floor-art"];
  const previewPlacement = await Promise.all(sharedRoomElements.map((selector) =>
    roomPreview.locator(selector).evaluate(relativePlacement)));
  await page.getByRole("button", { name: "지금 모습 저장하기" }).click();
  await expect.poll(() => roomPositions.table.x).toBeGreaterThan(firstPosition + 1);
  expect(roomHidden.has("ornament")).toBe(true);
  await page.goto("/");
  await expect(page.locator(".bk-home-room .bk-room-art-table")).not.toHaveCSS("translate", "0px");
  await expect(page.locator(".bk-home-room .bk-room-art-table")).toHaveCSS("scale", "0.55");
  for (const [index, selector] of sharedRoomElements.entries()) {
    const homePlacement = await page.locator(".bk-home-room").locator(selector).evaluate(relativePlacement);
    for (const [coordinateIndex, coordinate] of homePlacement.entries()) {
      if (selector === ".bk-room-floor-art" && coordinateIndex === 3) continue;
      expect(coordinate, selector).toBeCloseTo(previewPlacement[index][coordinateIndex], 3);
    }
  }
  const homeFloor = await page.locator(".bk-home-room .bk-room-floor-art").boundingBox();
  const navigation = await page.getByRole("navigation").boundingBox();
  expect(homeFloor!.y + homeFloor!.height).toBeGreaterThan(navigation!.y);
  await expect(page.locator(".bk-home-room .bk-room-art-ornament")).toHaveCount(0);
  await page.getByRole("navigation").getByRole("link", { name: "꾸미기" }).click();
  await editorCategories.getByRole("button", { name: "테이블", exact: true }).click();
  const tableChoice = page.getByRole("button", { name: "원목 테이블", exact: true });
  await expect(tableChoice).toHaveAttribute("aria-pressed", "true");
  await table.click();
  await roomPreview.getByRole("button", { name: "원목 테이블 제거" }).click();
  await expect(tableChoice).toHaveAttribute("aria-pressed", "false");
  await expect(table).toHaveCount(0);
  await page.getByRole("button", { name: "지금 모습 저장하기" }).click();
  await expect.poll(() => roomHidden.has("table")).toBe(true);
  await page.goto("/");
  await expect(page.locator(".bk-home-room")).toBeVisible();
  await expect(page.locator(".bk-home-room .bk-room-art-table")).toHaveCount(0);
  await page.getByRole("navigation").getByRole("link", { name: "꾸미기" }).click();
  await editorCategories.getByRole("button", { name: "소품", exact: true }).click();
  await page.getByRole("button", { name: "따뜻한 조명", exact: true }).click();
  await editorCategories.getByRole("button", { name: "화분", exact: true }).click();
  await page.getByRole("button", { name: "작은 초록 화분", exact: true }).click();
  for (const id of ["light-basic", "plant-basic"]) {
    const item = roomPreview.locator(`[data-furniture="${id}"]`);
    await item.scrollIntoViewIfNeeded();
    const itemBox = await item.boundingBox();
    const previewBox = await roomPreview.boundingBox();
    if (!itemBox || !previewBox) throw new Error(`Preview is missing for ${id}`);
    const y = itemBox.y + itemBox.height / 2;
    await page.mouse.move(itemBox.x + itemBox.width / 2, y);
    await page.mouse.down();
    await page.mouse.move(previewBox.x + previewBox.width * 0.75, y);
    await page.mouse.up();
  }
  await page.getByRole("button", { name: "지금 모습 저장하기" }).click();
  await expect.poll(() => roomPositions.ornament?.x).toBeGreaterThan(50);
  await expect.poll(() => roomPositions.plant?.x).toBeGreaterThan(50);
  const plant = roomPreview.locator('[data-furniture="plant-basic"]');
  const roomInterior = roomPreview.locator(".bk-room-interior");
  await plant.scrollIntoViewIfNeeded();
  const plantBox = await plant.boundingBox();
  const roomBox = await roomInterior.boundingBox();
  if (!plantBox || !roomBox) throw new Error("Plant or room preview is missing");
  const plantX = plantBox.x + plantBox.width / 2;
  await page.mouse.move(plantX, plantBox.y + plantBox.height / 2);
  await page.mouse.down();
  await page.mouse.move(plantX, Math.max(0, roomBox.y - 30));
  await page.mouse.up();
  await expect.poll(async () => (await plant.boundingBox())?.y ?? 0).toBeGreaterThanOrEqual(roomBox.y - 1);
  await page.getByRole("button", { name: "원상복구" }).click();
  await expect(roomPreview.locator('[data-furniture="sofa-basic"]')).toHaveCSS("scale", "1.13");
  await expect(roomPreview.locator('[data-furniture="table-basic"]')).toHaveCSS("scale", "1");
  await expect(roomPreview.locator('[data-furniture="decor-basic"]')).toHaveCSS("scale", "1.04");
  await expect(roomPreview.locator(".bk-room-art-plant, .bk-room-art-light")).toHaveCount(0);
  await page.getByRole("button", { name: "지금 모습 저장하기" }).click();
  await expect.poll(() => [room.plant, room.ornament]).toEqual([undefined, undefined]);
  await page.reload();
  await expect(roomPreview).toBeVisible();
  await expect(roomPreview.locator(".bk-room-art-plant, .bk-room-art-light")).toHaveCount(0);
});

test("journal shows saved attendance, all diary entries, and reward previews", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-11-25T03:00:00Z"));
  await page.route("**/api/features", (route) => route.fulfill({ json: { auth: true } }));
  await page.route("**/api/auth/me", (route) => route.fulfill({
    json: { user: { id: "reader", email: "reader@example.invalid", display_name: "Reader", role: "user" } },
  }));
  await page.route("**/api/bookku/visit", (route) => route.fulfill({ status: 204 }));
  await page.route("**/api/bookku", (route) => route.fulfill({ json: {
    books: [{ id: "book", title: "별빛 도서관", current_page: 0, total_pages: 60 }],
    records: [{ id: "note", book_id: "book", day: "2026-11-24", pages_read: 0, last_page: null,
      text: "쪽수를 지운 뒤에도 남은 일기", mood: "", drawing_id: null, photo_id: null }],
    furniture: [{ id: "shelf-purple", name: "별빛 책장", category: "shelf", owned: true, attendance_required: 1 }],
    room: {}, coins: 15, earnedDays: 1, attendanceDays: ["2026-11-24"],
    coinHistory: [{ kind: "attendance", day: "2026-11-24", coins: 10 }, { kind: "reflection", day: "2026-11-24", coins: 5 }],
  } }));

  await page.goto("/journal?day=2026-11-31");
  await expect(page.getByRole("button", { name: "2026-11-25" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("button", { name: "다음 달" })).toBeDisabled();
  await expect(page.getByText("이번 달 출석").locator("..")).toContainText("1일");
  await page.getByRole("button", { name: "2026-11-24 출석 감상", exact: true }).click();
  await expect(page.getByText("쪽수를 지운 뒤에도 남은 일기")).toBeVisible();
  await expect(page.getByText(/획득 코인.*\+15.*오늘 첫 독서 \+10/)).toBeVisible();
  await expect(page.getByRole("link", { name: "기록 수정" })).toBeVisible();

  await page.getByRole("button", { name: "이전 달" }).click();
  await expect(page.getByRole("heading", { name: "2026년 10월" })).toBeVisible();
  await page.getByRole("button", { name: "오늘로" }).click();
  await expect(page.getByRole("link", { name: "읽은 책 기록하기" })).toBeVisible();
  await page.getByRole("button", { name: "일기 모아보기" }).click();
  await expect(page.getByRole("heading", { name: "전체 독서 일기" })).toBeVisible();
  await expect(page.getByText("쪽수를 지운 뒤에도 남은 일기")).toBeVisible();

  await page.getByRole("button", { name: "1일 출석 보상 달성 미리보기" }).click();
  const preview = page.getByRole("dialog", { name: "별빛 책장" });
  await expect(preview.getByText("별빛 책장 · 받은 선물")).toBeVisible();
  await preview.getByRole("link", { name: "북카페에 배치하기" }).click();
  await expect(page).toHaveURL(/\/decorate$/);
});

test("first book and illustrated reading journal on a mobile viewport", async ({ page }) => {
  const mailbox = process.env.E2E_MAIL_DIRECTORY;
  test.skip(!mailbox, "Run against an isolated Bookku instance and set its local mailbox path.");
  if (!mailbox) return;
  const email = `mobile-${randomUUID()}@example.invalid`;
  const password = "mobile-bookku-password";
  await page.goto("/");
  await page.getByRole("link", { name: "회원가입" }).click();
  await page.getByLabel("표시 이름").fill("수호");
  await page.getByLabel("이메일", { exact: true }).fill(email);
  await page.getByLabel("비밀번호", { exact: true }).fill(password);
  await page.getByRole("button", { name: "회원가입" }).click();
  await expect(page).toHaveURL(/\/login$/);

  const messages = await Promise.all((await readdir(mailbox)).filter((file) => file.endsWith(".json"))
    .map(async (name) => JSON.parse(await readFile(join(mailbox, name), "utf8")) as { to: string; link: string }));
  const message = messages.find((mail) => mail.to === email);
  expect(message).toBeDefined();
  await page.goto(message!.link);
  await page.getByRole("button", { name: "이메일 확인하기" }).click();
  await expect(page.getByText("이메일을 확인했어요.")).toBeVisible();
  await page.getByRole("link", { name: "로그인", exact: true }).click();
  await page.getByLabel("이메일", { exact: true }).fill(email);
  await page.getByLabel("비밀번호", { exact: true }).fill(password);
  await page.getByRole("button", { name: "로그인", exact: true }).click();

  await page.getByRole("link", { name: "오늘도 책 읽기" }).click();
  await expect(page.getByRole("dialog", { name: "오늘 읽은 책 고르기" })).toBeVisible();
  await page.getByRole("button", { name: "새 책 등록하기" }).click();
  const newBook = page.getByRole("dialog", { name: "새 책 등록하기" });
  await expect(newBook).toBeVisible();
  await newBook.getByLabel("책 제목", { exact: true }).fill("별빛 도서관");
  await newBook.getByLabel("저자", { exact: true }).fill("독서 테스트");
  await newBook.getByLabel("전체 쪽수").fill("80");
  await newBook.getByRole("button", { name: "책 등록하기" }).click();

  await page.getByLabel("오늘 마지막으로 읽은 쪽").fill("15");
  await page.getByLabel("책을 읽고 어떤 느낌이 들었나요?").fill("별이 예뻤어요.");
  await page.getByText("글귀 남기기", { exact: false }).click();
  await page.getByLabel("인상 깊은 글귀").fill("별빛을 따라가요.");
  await page.getByRole("button", { name: "그림 그리기" }).click();
  const drawing = page.getByRole("dialog", { name: "그림 그리기" });
  const canvas = drawing.getByLabel("그림 그리기 도화지");
  await expect(canvas).toBeVisible();
  await canvas.scrollIntoViewIfNeeded();
  const bounds = (await canvas.boundingBox())!;
  await page.mouse.move(bounds.x + 25, bounds.y + 25);
  await page.mouse.down();
  await page.mouse.move(bounds.x + 100, bounds.y + 70, { steps: 6 });
  await page.mouse.up();
  await page.getByRole("button", { name: "실행 취소" }).click();
  await page.getByRole("button", { name: "다시 실행" }).click();
  await drawing.getByRole("button", { name: "그림 첨부하기" }).click();
  await expect(page.getByAltText("첨부 그림")).toBeVisible();
  await page.getByRole("button", { name: "사진 첨부" }).click();
  await page.getByLabel("독서 사진").setInputFiles("frontend/public/icons/icon-192.png");
  await expect(page.getByAltText("첨부 사진")).toBeVisible();
  await page.getByRole("button", { name: "무서워요" }).click();
  await page.getByRole("button", { name: "독서 일기 저장하기" }).click();
  await expect(page.getByText("별이 예뻤어요.")).toBeVisible();
  await expect(page.getByText(/\+16코인.*보유 16코인/)).toBeVisible();
  await expect(page.getByText("15쪽 읽었어요")).toBeVisible();
  await page.getByRole("button", { name: "좋아요", exact: true }).click();
  await expect(page.getByRole("button", { name: "좋아요", exact: true })).toHaveAttribute("aria-pressed", "true");
  await page.reload();
  await expect(page.getByText("별이 예뻤어요.")).toBeVisible();
  await page.getByRole("dialog", { name: "책 이야기" }).getByRole("button", { name: "닫기", exact: true }).click();
  await page.getByRole("link", { name: "내 기록", exact: true }).click();
  await expect(page.getByText("이번 달 출석")).toBeVisible();
  await page.getByRole("button", { name: "사진 확대" }).click();
  await expect(page.getByRole("dialog", { name: "사진" })).toBeVisible();
  await expect(page.getByRole("dialog").getByAltText("사진")).toBeVisible();
  await page.getByRole("button", { name: "닫기" }).click();
  await page.getByRole("link", { name: "기록 수정" }).click();
  await page.getByLabel("오늘 마지막으로 읽은 쪽").fill("18");
  await page.getByRole("button", { name: "독서 일기 저장하기" }).click();
  await expect(page.getByText("18쪽 읽었어요")).toBeVisible();
  await expect(page.locator(".bk-journal-totals > div")).toHaveCount(3);
  await expect(page.locator(".bk-journal-day-result")).toContainText("18쪽을 읽었어요!");
  await page.getByRole("button", { name: "이전 달" }).click();
  await expect(page.locator(".bk-journal-day-result")).toContainText("남긴 기록이 없어요.");
  await page.getByRole("button", { name: "다음 달" }).click();
  await expect(page.locator(".bk-journal-day-result")).toContainText("18쪽을 읽었어요!");
  await expect(page.getByRole("group", { name: "독서 기록 보기" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "기록 수정" })).toBeVisible();

  await page.goto("/settings");
  await expect(page.getByText("감상 1/1일")).toBeVisible();
  await page.getByRole("button", { name: "좋아한 책" }).click();
  await expect(page.getByRole("dialog").getByRole("link", { name: "별빛 도서관" })).toBeVisible();
  await page.getByRole("dialog").getByRole("button", { name: "뒤로", exact: true }).click();
  await page.getByRole("button", { name: "스크랩한 문장" }).click();
  await expect(page.getByRole("dialog").getByText("별빛을 따라가요.")).toBeVisible();
  await page.getByRole("link", { name: "원래 기록 보기" }).click();
  await expect(page).toHaveURL(/\/journal\?day=.*#reading-/);
  await expect(page.getByText("별빛을 따라가요.")).toBeVisible();

  await page.getByRole("link", { name: "북카페", exact: true }).click();
  await page.locator('.bk-home-shelf-row[data-rail="1"]').getByRole("button", { name: "대표 책 1번 추가" }).click();
  const featured = page.getByRole("dialog", { name: "대표책 고르기" });
  await featured.getByRole("button", { name: /별빛 도서관/ }).click();
  await expect(featured).toHaveCount(0);
  await expect(page.getByRole("button", { name: "별빛 도서관 수정하기" })).toBeVisible();
  await page.getByRole("button", { name: "별빛 도서관 수정하기" }).click();
  await expect(featured).toBeVisible();
  await featured.getByRole("button", { name: "닫기", exact: true }).click();
  await page.getByRole("link", { name: "꾸미기", exact: true }).click();
  await page.getByRole("link", { name: "상점", exact: true }).click();
  await page.getByRole("link", { name: "미리보기", exact: true }).first().click();
  await page.getByRole("button", { name: "지금 모습 저장하기" }).click();
  await expect(page.getByText("북카페를 꾸몄어요.")).toBeVisible();

  if (process.env.E2E_CAPTURE_DIR) {
    for (const path of ["/", "/books", "/decorate", "/journal"]) {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await page.screenshot({ path: join(process.env.E2E_CAPTURE_DIR, (path.slice(1) || "home") + ".png"), fullPage: true });
    }
  }
});
