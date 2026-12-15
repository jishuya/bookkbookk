import { randomUUID } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { devices, expect, test, type Page } from "@playwright/test";

test.use({ ...devices["iPhone 13"], defaultBrowserType: "chromium", reducedMotion: "reduce" });

test("separates the home display from the finished-book shelves", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route("**/api/features", (route) => route.fulfill({ json: { auth: true } }));
  await page.route("**/api/auth/me", (route) => route.fulfill({
    json: { user: { id: "reader", email: "reader@example.com", display_name: "Reader", role: "user" } },
  }));
  await page.route("**/api/bookku/visit", (route) => route.fulfill({ json: {} }));
  const books = Array.from({ length: 38 }, (_, index) => ({
    id: `shelf-${index}`, title: `책 ${index + 1}`, author: "작가",
    total_pages: 40, current_page: index === 37 ? 5 : 40,
    cover_url: index === 3 ? "/icons/icon-192.png" : index === 4 ? "/missing-cover.png" : null,
    created_at: "2026-11-23T15:00:00Z", featured_slot: index === 0 ? 1 : null, featured_reason: "",
  }));
  await page.route("**/api/bookku/exhibitions", (route) => route.fulfill({
    json: { exhibitions: [{ id: "1", archived_at: "2026-11-25T00:00:00Z",
      books: [{ title: "지난 추천 책", author: "작가", reason: "그림이 재미있어요." }] }], next: null },
  }));
  const longTitle = "(고정욱 선생님이 들려주는) 다정한 말 단단한 말";
  books[36].title = longTitle;
  let shelfId = "shelf-purple";
  const completionRecord = (bookId: string) => ({
    id: `completed-${bookId}`, book_id: bookId, day: "2026-11-24", last_page: 40,
    pages_read: 40, text: "", mood: "", drawing_id: null, photo_id: null,
  });
  const records = [completionRecord("shelf-36")];
  await page.route("**/api/bookku", (route) => route.fulfill({
    json: { books, records, furniture: [], room: { shelf: shelfId, ornament: "light-basic" }, coins: 0, earnedDays: 0 },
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
  await expect(room).toBeVisible();
  await expect.poll(() => room.evaluate((element) => {
    const shell = element.closest(".bk-shell")!;
    const wallpaper = getComputedStyle(shell.querySelector(".bk-home")!, "::before");
    return {
      wallpaper: wallpaper.backgroundImage.includes("wall-basic-room"),
      inset: wallpaper.inset,
      heading: getComputedStyle(shell.querySelector(".bk-page-heading")!).backgroundImage,
      room: getComputedStyle(element, "::before").backgroundImage,
      cafe: getComputedStyle(element.querySelector(".bk-cafe")!).backgroundColor,
    };
  })).toEqual({ wallpaper: true, inset: "0px", heading: "none", room: "none", cafe: "rgba(0, 0, 0, 0)" });
  await expect(room.locator(".bk-room-art-plant")).toHaveCount(0);
  await expect(room.locator(".bk-room-art-light")).toBeVisible();
  await expect.poll(() => room.evaluate((element) => {
    const roomBounds = element.getBoundingClientRect();
    const shell = element.closest(".bk-shell")!.getBoundingClientRect();
    const navigation = element.closest(".bk-shell")!.querySelector(".bk-nav")!.getBoundingClientRect();
    return Math.max(shell.left - roomBounds.left, roomBounds.right - shell.right, roomBounds.bottom - navigation.top);
  })).toBeLessThan(1);
  const shelfArt = () => shelf.evaluate((element) => getComputedStyle(element).backgroundImage);
  const expectArrowsCentered = async (...names: string[]) => {
    const shelfBounds = (await shelf.boundingBox())!;
    for (const name of names) {
      const arrow = room.getByRole("button", { name });
      await expect(arrow).toBeVisible();
      const bounds = (await arrow.boundingBox())!;
      const horizontalOffset = bounds.x + bounds.width / 2 - (shelfBounds.x + shelfBounds.width / 2);
      expect(name === "왼쪽 책장" ? horizontalOffset : -horizontalOffset).toBeLessThan(0);
      expect(Math.abs(bounds.y + bounds.height / 2 - (shelfBounds.y + shelfBounds.height / 2))).toBeLessThan(1);
    }
  };
  await expect.poll(shelfArt).toMatch(/shelf-purple-room(?:-[^/]+)?\.webp/);
  await expect(room.locator(".bk-shelf-lights img")).toHaveCount(6);
  await expectArrowsCentered("왼쪽 책장", "오른쪽 책장");
  const displayLabel = room.locator(".bk-home-shelf").getByRole("heading", { name: "Reader의 추천도서" });
  await expect(displayLabel).toBeVisible();
  const signFontSize = await displayLabel.evaluate((element) => getComputedStyle(element).fontSize);
  const firstRow = room.getByRole("group", { name: "추천 책장 1단" });
  const rests = firstRow.locator("button.bk-home-add.bk-book-rest");
  await expect(rests).toHaveText(["+대표책추가", "+대표책추가"]);
  await expect(firstRow.getByRole("link", { name: "책 1, 100% 읽음" })).toBeVisible();
  await expect(firstRow.locator(".bk-sample-cover strong")).toHaveText("책 1");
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
  await expect(editPicker.getByRole("button", { name: /^책 4 / }).locator(".bk-cover img").first())
    .toHaveAttribute("src", "/icons/icon-192.png");
  const sampleCover = editPicker.getByRole("button", { name: /^책 2 / }).locator(".bk-sample-cover img");
  await expect(sampleCover).toHaveAttribute("src", /-cover.*\.(?:png|webp)$/);
  const sampleCoverUrl = (await sampleCover.getAttribute("src"))!;
  await alreadyFeatured.click();
  const featuredToast = editPicker.locator(".feedback-toast")
    .filter({ hasText: "이미 대표책으로 지정된 책이에요. 다른 책을 골라 주세요." });
  await expect(featuredToast).toBeVisible();
  await expect.poll(() => featuredToast.evaluate((element) => {
    const toast = element.getBoundingClientRect();
    const shell = document.querySelector(".bk-shell")!.getBoundingClientRect();
    return Math.max(Math.abs(toast.left - shell.left), Math.abs(toast.right - shell.right));
  })).toBeLessThan(1);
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
  const featuredSample = secondRow.getByRole("link", { name: "책 2, 100% 읽음" });
  await expect(featuredSample).toBeVisible();
  await expect(featuredSample.locator(".bk-sample-cover img")).toHaveAttribute("src", sampleCoverUrl);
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

  const swipe = (direction: "left" | "right") => room.evaluate((element, direction) => {
    const emit = (type: string, clientX: number) => {
      const touch = new Touch({ identifier: 1, target: element, clientX, clientY: 200 });
      element.dispatchEvent(new TouchEvent(type, {
        bubbles: true, touches: type === "touchstart" ? [touch] : [], changedTouches: [touch],
      }));
    };
    emit("touchstart", direction === "left" ? 240 : 100);
    emit("touchend", direction === "left" ? 100 : 240);
  }, direction);
  await swipe("left");
  await expect(room.getByText("완독책장 1/2")).toBeVisible();
  await expectArrowsCentered("왼쪽 책장");
  await expect.poll(shelfArt).toMatch(/shelf-purple-finished(?:-[^/]+)?\.webp/);
  const finishedLabel = room.getByRole("heading", { name: "Reader의 완독도서들" });
  await expect(finishedLabel).toBeVisible();
  await expect(finishedLabel).toHaveCSS("font-size", signFontSize);
  await expect(room.locator(".bk-shelf-lights, .bk-room-art-light")).toHaveCount(0);
  await expect(displayLabel).toHaveCount(0);
  await expect(room.locator(".bk-home-spine")).toHaveCount(36);
  for (const row of [1, 2, 3]) {
    const rowSpines = room.getByRole("group", { name: `완독 책장 ${row}단` }).getByRole("button");
    expect(await rowSpines.evaluateAll((buttons) => buttons.map((button) => button.getAttribute("aria-label"))))
      .toEqual(Array.from({ length: 12 }, (_, index) => `책 ${(row - 1) * 12 + index + 1}`));
    await expect(rowSpines).toHaveText(Array<string>(12).fill(""));
  }
  const spines = room.getByRole("group", { name: "완독 책장 1단" }).getByRole("button");
  const spineArt = await spines.evaluateAll((links) => links.map((link) => {
    const art = getComputedStyle(link, "::before");
    return { background: art.backgroundImage, filter: art.filter };
  }));
  expect(spineArt.every(({ background }) => background.includes("home-book-spine"))).toBe(true);
  expect(new Set(spineArt.map(({ filter }) => filter)).size).toBeGreaterThan(1);
  const spineCover = room.getByRole("button", { name: "책 4", exact: true }).locator(".bk-home-spine-cover");
  await expect.poll(() => spineCover.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);
  await expect(spineCover).toHaveCSS("object-fit", "cover");
  const brokenCoverSpine = room.getByRole("button", { name: "책 5", exact: true });
  await expect(brokenCoverSpine.locator(".bk-home-spine-sample")).toHaveAttribute("src", /-spine[^"]*\.(?:png|webp)/);
  await expect(room.locator(".bk-home-shelf-row .bk-book-rest")).toHaveCount(0);
  await expect(room.getByRole("button", { name: "추천 카드" })).toHaveCount(0);
  await expect(room.getByRole("button", { name: "책 1", exact: true })).toBeVisible();
  await expect(room.getByRole("button", { name: "책 2", exact: true })).toBeVisible();
  await expect(room.getByRole("button", { name: "대표 책 변경" })).toHaveCount(0);
  expect(await room.locator(".bk-room-art-table").boundingBox()).toEqual(table);

  const titleBubble = room.locator(".bk-home-spine-title");
  await spines.nth(0).tap();
  await expect(titleBubble.locator("p")).toHaveText("책 1");
  await expect(spines.nth(0)).toHaveAttribute("aria-expanded", "true");
  await spines.nth(1).tap();
  await expect(titleBubble.locator("p")).toHaveText("책 2");
  await page.keyboard.press("Escape");
  await expect(titleBubble).toHaveCount(0);
  await expect(spines.nth(1)).toBeFocused();
  await spines.nth(1).tap();
  const spineBounds = (await spines.nth(1).boundingBox())!;
  await page.touchscreen.tap(380, spineBounds.y + spineBounds.height / 2);
  await expect(titleBubble).toHaveCount(0);
  await spines.nth(1).tap();
  await spines.nth(1).tap();
  await expect(titleBubble).toHaveCount(0);
  await spines.nth(1).tap();

  await swipe("left");
  await expect(titleBubble).toHaveCount(0);
  await expect(room.getByText("완독책장 1/2")).toBeVisible();
  await swipe("right");
  await expect(displayLabel).toBeVisible();
  await swipe("right");
  await expect(room.getByText("완독책장 2/2")).toBeVisible();
  await expect.poll(shelfArt).toMatch(/shelf-purple-finished(?:-[^/]+)?\.webp/);
  await expect(room.locator(".bk-home-spine")).toHaveCount(1);
  await expect(room.getByRole("group", { name: "완독 책장 1단" }).getByRole("button")).toHaveAccessibleName(longTitle);
  await swipe("right");
  await expect(room.getByText("완독책장 2/2")).toBeVisible();
  await expectArrowsCentered("오른쪽 책장");
  await room.getByRole("button", { name: longTitle, exact: true }).tap();
  await expect(titleBubble.locator("p")).toHaveText(longTitle);
  const bubbleBounds = (await titleBubble.boundingBox())!;
  expect(bubbleBounds.x).toBeGreaterThanOrEqual(12);
  expect(bubbleBounds.x + bubbleBounds.width).toBeLessThanOrEqual(390 - 12);
  const bookDetailsIcon = titleBubble.getByRole("link", { name: "책 상세 열기" });
  await expect(bookDetailsIcon.locator("img")).toBeVisible();
  const title = titleBubble.locator("p");
  const { lastWordsShareLine, unusedTitleWidth } = await title.evaluate((element) => {
    const text = element.firstChild!;
    const range = document.createRange();
    range.setStart(text, text.textContent!.lastIndexOf("단단한"));
    range.setEnd(text, text.textContent!.length);
    const lastWordsShareLine = range.getClientRects().length === 1;
    range.selectNodeContents(element);
    return {
      lastWordsShareLine,
      unusedTitleWidth: element.getBoundingClientRect().width - range.getBoundingClientRect().width,
    };
  });
  expect(lastWordsShareLine).toBe(true);
  expect(unusedTitleWidth).toBeLessThanOrEqual(1);
  const titleBounds = (await title.boundingBox())!;
  const iconBounds = (await bookDetailsIcon.boundingBox())!;
  expect(iconBounds.x).toBeGreaterThanOrEqual(titleBounds.x + titleBounds.width);
  await bookDetailsIcon.tap();
  await expect(page.getByRole("dialog", { name: "책 이야기" })).toBeVisible();

  shelfId = "shelf-basic";
  await page.goto("/");
  await expect(room.locator(".bk-shelf-lights img")).toHaveCount(6);
  await room.getByRole("button", { name: "왼쪽 책장" }).click();
  await expect(room.getByRole("heading", { name: "Reader의 완독도서들" })).toBeVisible();
  await expect(room.locator(".bk-shelf-lights, .bk-room-art-light")).toHaveCount(0);
  await expect(room.getByRole("group", { name: "완독 책장 1단" }).getByRole("button")).toHaveAccessibleName(longTitle);

  books[36].current_page = 5;
  await page.reload();
  await expect(displayLabel).toBeVisible();
  await swipe("right");
  await expect(room.getByText("완독책장 2/2")).toBeVisible();
  await expect(room.locator(".bk-home-spine")).toHaveCount(0);
  await swipe("left");
  await expect(displayLabel).toBeVisible();
  await swipe("left");
  await expect(room.getByText("완독책장 1/2")).toBeVisible();
  await expect(room.locator(".bk-home-spine")).toHaveCount(36);

  books[36].current_page = 40;
  for (let index = 38; index < 74; index++) {
    books.push({ ...books[0], id: `shelf-${index}`, title: `책 ${index + 1}`, featured_slot: null });
    records.unshift(completionRecord(`shelf-${index}`));
  }
  await page.reload();
  await expect(displayLabel).toBeVisible();
  await swipe("right");
  await expect(room.getByText("완독책장 2/3")).toBeVisible();
  await expect(room.locator(".bk-home-spine")).toHaveCount(36);
  await swipe("left");
  await swipe("left");
  await expect(room.getByText("완독책장 1/3")).toBeVisible();
  await swipe("left");
  await expect(room.getByText("완독책장 3/3")).toBeVisible();
  await expect(room.locator(".bk-home-spine")).toHaveAccessibleName("책 74");

  books.splice(10);
  await page.reload();
  await expect(displayLabel).toBeVisible();
  await swipe("left");
  await expect(room.getByRole("group", { name: "완독 책장 1단" }).getByRole("button")).toHaveCount(10);
  await expect(room.getByRole("group", { name: "완독 책장 2단" }).getByRole("button")).toHaveCount(0);
});

test("opens the full record editor from a saved book story and returns after saving", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await page.clock.setFixedTime(new Date("2026-11-28T12:00:00Z"));
  await page.route("**/api/features", (route) => route.fulfill({ json: { auth: true } }));
  await page.route("**/api/auth/me", (route) => route.fulfill({
    json: { user: { id: "reader", email: "reader@example.com", display_name: "Reader", role: "user" } },
  }));
  await page.route("**/api/bookku/visit", (route) => route.fulfill({ json: {} }));
  let review = "";
  let currentPage = 10;
  let pageRecordId = "page-record";
  await page.route("**/api/bookku/records/remove-reflection", (route) => {
    expect(route.request().postDataJSON()).toEqual({ id: "review", book: "story" });
    review = "";
    return route.fulfill({ status: 204 });
  });

  let favorite = false;
  let rejectRecommendation = false;
  await page.route("**/api/bookku/favorites", (route) => {
    expect(route.request().postDataJSON().book).toBe("story");
    favorite = route.request().postDataJSON().favorite;
    return route.fulfill({ status: 204 });
  });
  let recommendation: string | null = null;
  let rating = 0;
  let featuredSlot: number | null = 1;
  await page.route("**/api/bookku/story-recommendation", (route) => {
    if (rejectRecommendation) return route.fulfill({ status: 404, json: {
      error: { code: "API_NOT_FOUND", message: "요청한 API를 찾을 수 없습니다." },
    } });
    const body = route.request().postDataJSON();
    expect(body.book).toBe("story");
    recommendation = body.recommendation;
    rating = body.rating;
    return route.fulfill({ status: 204 });
  });
  await page.route("**/api/bookku/records", (route) => {
    const record = route.request().postDataJSON();
    if (record.lastPage != null) {
      currentPage = record.lastPage;
      pageRecordId = record.id;
    }
    if (record.pageRanges?.length) currentPage = record.pageRanges.at(-1)[1];
    const firstReview = record.text && !review;
    if (record.text) review = record.text;
    return route.fulfill({ json: firstReview
      ? { rewards: [{ kind: "reflection", coins: 5 }], coins: 10 }
      : {} });
  });
  await page.route("**/api/bookku", (route) => route.fulfill({
    json: {
      books: [{ id: "story", title: "달빛 도서관", author: "정민주", total_pages: 40, current_page: currentPage, favorite, cover_url: "/icons/icon-192.png",
        created_at: "2026-11-23T15:00:00Z", featured_slot: featuredSlot, story_recommendation: recommendation,
        story_ribbon: recommendation || rating ? 0 : null, rating,
        reading_ended_on: currentPage === 40 ? "2026-11-27" : null }],
      records: [
        { id: pageRecordId, book_id: "story", day: "2026-11-25", last_page: currentPage, pages_read: currentPage, text: "" },
        ...(review ? [{ id: "review", book_id: "story", day: "2026-11-24", last_page: 14, pages_read: 4, text: review }] : []),
      ],
      furniture: [], room: {}, coins: 0, earnedDays: 0,
    },
  }));

  await page.goto("/");
  const story = page.getByRole("dialog", { name: "책 이야기" });
  await page.getByRole("link", { name: "내 책장" }).click();
  await page.getByRole("button", { name: "읽는 중", exact: true }).click();
  const book = page.getByRole("link", { name: "달빛 도서관", exact: true });
  await book.click();
  await expect(story.locator(".bk-story-reading-state")).toHaveText("읽는 중");
  const progressBadge = story.locator(".bk-detail-cover .bk-story-status");
  await expect(progressBadge).toHaveText("25%");
  const milestone = story.locator(".bk-detail-cover .bk-story-milestone");
  await expect(milestone).toHaveCount(0);
  const scrollPanel = story.locator(":scope > .overlay-panel > .overflow-auto");
  expect((await progressBadge.boundingBox())!.y).toBeGreaterThan((await scrollPanel.boundingBox())!.y);
  await expect(story.getByRole("heading", { name: "책 이야기" })).toHaveCount(0);
  const cover = story.locator(".bk-detail-cover");
  const coverTop = (await cover.boundingBox())!.y;
  await cover.hover();
  await page.mouse.wheel(0, 120);
  await expect.poll(() => scrollPanel.evaluate((panel) => panel.scrollTop)).toBeGreaterThan(0);
  const coverMovement = coverTop - (await cover.boundingBox())!.y;
  expect(coverMovement).toBeGreaterThan(0);
  await scrollPanel.evaluate((panel) => { panel.scrollTop = 0; });
  await expect(story.getByRole("slider")).toHaveCount(0);
  await expect(story.getByRole("img", { name: "읽은 구간 1~10쪽" })).toBeVisible();
  await expect(story.locator(".bk-story-days")).toContainText("2026.11.25");
  const recommendationCard = story.locator(".bk-story-feature");
  await expect(recommendationCard).toHaveAttribute("data-empty", "true");
  const emptyReview = story.locator(".bk-story-empty");
  const storyPaper = recommendationCard.locator(".bk-story-feature-paper");
  await expect(storyPaper).toHaveCSS("border-image-source", /story-scroll-champagne/);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await expect(storyPaper).toHaveCSS("animation-name", "bk-story-scroll-paper");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(recommendationCard.locator(".bk-story-quote-icon")).toHaveText("❞");
  await expect(recommendationCard.getByText("아직 등록된 한줄평이 없어요")).toHaveCount(0);
  await expect(recommendationCard.getByRole("button", { name: "한줄평 남기기" })).toBeVisible();
  await expect(recommendationCard.getByText("이 책을 읽고 느낀 점을 한줄평으로 남겨보세요", { exact: false })).toBeVisible();
  await expect(emptyReview.getByText("아직 작성된 독서감상이 없어요")).toBeVisible();
  await expect(emptyReview.getByRole("link", { name: "기록하기" })).toBeVisible();
  await expect(story.getByRole("button", { name: "대표 책 변경" })).toHaveCount(0);
  await page.goBack();
  await expect(story).toHaveCount(0);
  await expect(page.getByRole("button", { name: "읽는 중", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(book).toBeFocused();

  await book.click();
  const writeLink = story.getByRole("link", { name: "기록하기", exact: true });
  await expect(story.getByRole("textbox")).toHaveCount(0);
  await writeLink.click();
  await expect(page).toHaveURL(/\/record\/story$/);
  await expect(story).toHaveCount(0);
  await page.getByLabel("1번 끝 쪽", { exact: true }).fill("14");
  await expect(page.getByRole("img", { name: "읽은 구간 1~14쪽" })).toBeVisible();
  await page.getByRole("button", { name: "생각노트" }).click();
  await page.getByLabel("책을 읽고 어떤 느낌이 들었나요?").fill("#구름빵 장면이 기억에 남아요.");
  await page.getByRole("button", { name: "독서 기록 저장하기" }).click();
  const reward = page.getByRole("dialog", { name: "코인을 받았어요!" });
  await expect(reward.getByText("+5코인", { exact: true })).toBeVisible();
  await expect(reward.getByText("오늘 첫 감상")).toBeVisible();
  await expect(reward.getByText("10코인", { exact: true })).toBeVisible();
  await expect(page).toHaveURL(/\/record\/story$/);
  await reward.getByRole("button", { name: "확인" }).click();
  await expect(reward).toHaveCount(0);
  await expect(story.locator(".bk-story-reviews .bk-reading-card")).toHaveCount(1);
  await expect(story.locator(".bk-story-reviews > header").getByRole("link", { name: "기록하기", exact: true })).toBeVisible();
  await expect(emptyReview).toHaveCount(0);
  await expect(story.getByText("#구름빵 장면이 기억에 남아요.")).toBeVisible();
  await expect(story.getByRole("heading", { name: "독서감상", exact: true })).toBeVisible();
  await expect(story.locator(".bk-story-reviews .bk-story-record-date")).toContainText("(14쪽)");
  await expect(story.getByRole("list", { name: "감상 태그" }).getByRole("listitem"))
    .toHaveText(["#구름빵"]);
  await expect(story.getByText("4쪽 읽었어요", { exact: false })).toHaveCount(0);

  await story.getByRole("button", { name: "감상 메뉴" }).click();
  const editReflection = story.getByRole("link", { name: "수정하기" });
  await editReflection.hover();
  await expect(editReflection).toHaveCSS("background-color", "rgb(240, 218, 196)");
  await editReflection.click();
  await expect(page).toHaveURL(/\/record\/story\?edit=review$/);
  await expect(page.getByLabel("책을 읽고 어떤 느낌이 들었나요?")).toHaveValue("#구름빵 장면이 기억에 남아요.");
  await expect(page.getByLabel("태그 (선택)")).toHaveCount(0);
  const recordedPage = page.getByLabel("이전 기록의 마지막 쪽");
  await expect(recordedPage).toHaveValue("14");
  await expect(page.getByRole("img", { name: "읽은 구간 1~14쪽" })).toBeVisible();
  const updatedNote = "#구름빵 장면이 기억에 남아요.\n#마음의위로 #따뜻한이야기";
  await page.getByLabel("책을 읽고 어떤 느낌이 들었나요?").fill(updatedNote);
  await page.getByRole("button", { name: "독서 기록 저장하기" }).click();
  await expect(story.getByRole("heading", { name: "독서감상" })).toBeVisible();

  await expect(story.getByRole("list", { name: "감상 태그" }).getByRole("listitem"))
    .toHaveText(["#구름빵", "#마음의위로", "#따뜻한이야기"]);
  await expect(story.locator(".bk-reading-card .bk-note")).toHaveText(updatedNote);

  const recommendationText = "차분히 읽기 좋은 책이에요.";
  const startRecommendation = recommendationCard.getByRole("button", { name: "한줄평 남기기" });
  const outsideRecommendation = story.getByRole("heading", { name: "독서감상" });
  const fourthStar = recommendationCard.locator("label").filter({ has: page.getByRole("radio", { name: "4점" }) });
  const recommendationInput = recommendationCard.getByRole("textbox", { name: "한줄평 입력" });
  const saveRecommendation = recommendationCard.getByRole("button", { name: "저장", exact: true });
  await startRecommendation.click();
  await fourthStar.click();
  await outsideRecommendation.click();
  await expect(recommendationInput).toBeVisible();
  await recommendationCard.getByRole("button", { name: "취소", exact: true }).click();
  await expect(startRecommendation).toBeVisible();
  await expect(recommendationCard.getByRole("img", { name: "별점 5점 만점에 4점" })).toHaveCount(0);

  await startRecommendation.click();
  await fourthStar.click();
  await saveRecommendation.click();
  await expect(recommendationCard.getByRole("img", { name: "별점 5점 만점에 4점" })).toBeVisible();
  expect(recommendation).toBe("");

  await startRecommendation.click();
  await expect(recommendationCard).toHaveCount(1);
  await expect(page.getByRole("dialog")).toHaveCount(1);
  await expect(recommendationCard.getByText(/책방지기의 추천사|책 별점/)).toHaveCount(0);
  await expect(storyPaper.getByRole("textbox", { name: "한줄평 입력" })).toBeFocused();
  await recommendationInput.fill(recommendationText);
  const ratingOption = recommendationCard.getByRole("group", { name: "별점" }).getByRole("radio", { name: "4점" });
  await expect(ratingOption).toBeChecked();
  rejectRecommendation = true;
  await saveRecommendation.click();
  const recommendationToast = story.locator(".feedback-toast").filter({ hasText: "한줄평을 저장하지 못했어요. 요청한 API를 찾을 수 없습니다." });
  await expect(recommendationToast).toBeVisible();
  await expect(recommendationInput).toHaveValue(recommendationText);
  await expect(ratingOption).toBeChecked();
  rejectRecommendation = false;
  await saveRecommendation.click();
  await expect(story.getByText(recommendationText)).toBeVisible();
  await expect(recommendationCard).toHaveAttribute("data-saved", "true");
  await expect(recommendationCard.locator(".bk-story-feature-paper").getByText(recommendationText)).toBeVisible();
  await expect(recommendationCard.getByText("책방지기 추천")).toBeVisible();
  await expect(recommendationCard.getByText("Reader 추천", { exact: true })).toHaveCount(0);
  await expect(recommendationCard.getByText("책방지기의 추천사")).toHaveCount(0);
  await writeLink.click();
  await page.getByRole("button", { name: "완독", exact: true }).click();
  await page.getByRole("button", { name: "독서 기록 저장하기" }).click();
  await expect(story.locator(".bk-story-reading-state")).toHaveText("완독");
  await expect(story.locator(".bk-detail-cover .bk-story-status")).toHaveText("100%");
  await expect(milestone).toHaveText("★ 완독 1권째");
  await expect(story.getByText("완독 일정")).toHaveCount(0);
  await page.goto("/");
  const shelfRow = page.getByRole("group", { name: "추천 책장 1단" });
  const shelfRecommendation = shelfRow.getByRole("button", { name: "달빛 도서관 추천사" });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  const recommendationPaper = shelfRow.getByText(recommendationText, { exact: true });
  const paperRoll = shelfRow.locator(".bk-home-recommendation-roll");
  const shelfCover = shelfRow.getByRole("link", { name: /^달빛 도서관,/ }).locator(".bk-cover");
  const coverBounds = (await shelfCover.boundingBox())!;
  const handleBounds = (await shelfRecommendation.boundingBox())!;
  expect(handleBounds.width).toBeGreaterThan(handleBounds.height);
  expect(handleBounds.width).toBeGreaterThan(coverBounds.width);
  expect(handleBounds.x + handleBounds.width / 2).toBeCloseTo(coverBounds.x + coverBounds.width / 2);
  await expect.poll(() => shelfRecommendation.evaluate(
    (button) => getComputedStyle(button, "::before").backgroundImage,
  )).toContain("story-scroll-champagne-rolled");
  await expect(shelfRecommendation).toHaveAttribute("aria-expanded", "false");
  await expect(recommendationPaper).toBeHidden();
  await shelfRecommendation.click();
  await expect(shelfRecommendation).toHaveAttribute("aria-expanded", "true");
  await expect(recommendationPaper).toBeVisible();
  await expect.poll(async () => (await paperRoll.boundingBox())?.height ?? 0).toBeGreaterThan(24);
  const rollBounds = (await paperRoll.boundingBox())!;
  expect(rollBounds.width).toBeGreaterThan(handleBounds.width);
  expect(rollBounds.x + rollBounds.width / 2).toBeCloseTo(handleBounds.x + handleBounds.width / 2);
  expect((await recommendationPaper.boundingBox())!.width).toBeGreaterThan(coverBounds.width);
  expect((await shelfRecommendation.boundingBox())!.y).toBeCloseTo(handleBounds.y);
  expect(rollBounds.y).toBeGreaterThanOrEqual(coverBounds.y + coverBounds.height);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page).toHaveURL("/");
  await shelfRecommendation.click();
  await expect(shelfRecommendation).toHaveAttribute("aria-expanded", "false");
  await expect(recommendationPaper).toBeHidden();
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(shelfRow.getByRole("link", { name: /^달빛 도서관,/ })).toHaveAttribute("href", "/books/story");
  await page.goto("/books/story");
  await expect(story.getByText(recommendationText)).toBeVisible();
  await expect(recommendationCard).toHaveAttribute("data-saved", "true");
  await expect(recommendationCard.getByRole("img", { name: "별점 5점 만점에 4점" })).toBeVisible();
  const recommendationMenu = recommendationCard.getByRole("button", { name: "한줄평 메뉴" });
  await expect(recommendationCard.getByRole("button", { name: "수정", exact: true })).toHaveCount(0);
  await recommendationMenu.click();
  await recommendationCard.getByRole("button", { name: "수정", exact: true }).click();
  await expect(recommendationInput).toHaveValue(recommendationText);
  await recommendationCard.getByRole("button", { name: "취소", exact: true }).click();
  await recommendationMenu.click();
  await recommendationCard.getByRole("button", { name: "삭제", exact: true }).click();
  await page.getByRole("dialog", { name: "한줄평을 삭제할까요?" }).getByRole("button", { name: "삭제", exact: true }).click();
  await expect(startRecommendation).toBeVisible();
  await page.reload();
  await expect(recommendationCard).toHaveAttribute("data-empty", "true");
  expect(recommendation).toBe("");
  expect(rating).toBe(0);
  await expect(story.locator(".bk-story-days")).toContainText("완독일2026.11.27");
  const like = story.locator(".bk-book-summary").getByRole("button", { name: "좋아요", exact: true });
  await expect(like).toHaveAttribute("aria-pressed", "false");
  await expect(like.locator(".bk-story-like-heart")).toBeVisible();
  await like.click();
  await expect(like).toHaveAttribute("aria-pressed", "true");
  await page.reload();
  await expect(like).toHaveAttribute("aria-pressed", "true");
  await like.click();
  await expect(like).toHaveAttribute("aria-pressed", "false");
  await page.reload();
  await expect(like).toHaveAttribute("aria-pressed", "false");
  await story.getByRole("button", { name: "감상 메뉴" }).click();
  const removeReflection = story.getByRole("button", { name: "감상만 삭제", exact: true });
  await removeReflection.hover();
  await expect(removeReflection).toHaveCSS("background-color", "rgb(240, 218, 196)");
  await removeReflection.click();
  const deleteConfirmation = page.getByRole("dialog", { name: "독서감상을 삭제할까요?" });
  await deleteConfirmation.getByRole("button", { name: "취소", exact: true }).click();
  await expect(story.locator(".bk-story-reviews .bk-reading-card")).toHaveCount(1);
  await story.getByRole("button", { name: "감상 메뉴" }).click();
  await story.getByRole("button", { name: "감상만 삭제", exact: true }).click();
  await deleteConfirmation.getByRole("button", { name: "삭제", exact: true }).click();
  await expect(emptyReview.getByText("아직 작성된 독서감상이 없어요")).toBeVisible();
  await expect(emptyReview.getByRole("link", { name: "기록하기" })).toBeVisible();
  await expect(story.locator(".bk-reading-card")).toHaveCount(0);
  await writeLink.click();
  await page.goBack();
  await expect(story).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page).toHaveURL(/\/books$/);
  await page.goto("/books/story");
  await expect(progressBadge).toHaveText("100%");

  const close = story.getByRole("button", { name: "닫기", exact: true });
  await scrollPanel.evaluate((panel) => { panel.scrollTop = 0; });
  const dialogBounds = (await story.boundingBox())!;
  const closeBounds = (await close.boundingBox())!;
  const topInset = closeBounds.y - dialogBounds.y;
  const rightInset = dialogBounds.x + dialogBounds.width - closeBounds.x - closeBounds.width;
  expect(topInset).toBeGreaterThanOrEqual(32);
  expect(topInset).toBeLessThan(40);
  expect(rightInset).toBeGreaterThanOrEqual(16);
  expect(rightInset).toBeLessThan(32);
  await close.click();
  await expect(page).toHaveURL(/\/books$/);
  await expect(story).toHaveCount(0);
  featuredSlot = null;
  await page.goto("/books/story");
  await expect(story.getByRole("heading", { name: "달빛 도서관" })).toBeVisible();
  await expect(recommendationCard).toHaveCount(0);
});

test("guards completed books and permits disjoint ranges before completion", async ({ page }) => {
  let latestPage = 40;
  await page.clock.setFixedTime(new Date("2026-12-10T12:00:00+09:00"));
  let savedRecord: unknown;
  await page.route("**/api/features", (route) => route.fulfill({ json: { auth: true } }));
  await page.route("**/api/auth/me", (route) => route.fulfill({
    json: { user: { id: "reader", email: "reader@example.com", display_name: "Reader", role: "user" } },
  }));
  await page.route("**/api/bookku/visit", (route) => route.fulfill({ status: 204 }));
  await page.route("**/api/bookku", (route) => route.fulfill({ json: {
    books: [{ id: "book", title: "달빛 도서관", author: "정민주", total_pages: 40, current_page: latestPage }],
    records: [
      { id: "latest", book_id: "book", day: "2026-11-26", last_page: latestPage },
      { id: "earlier", book_id: "book", day: "2026-11-24", last_page: 20 },
      { id: "ranges", book_id: "book", day: "2026-11-23", last_page: null, page_ranges: [[1, 10], [30, 34]] },
    ],
    furniture: [], room: {}, coins: 0, earnedDays: 0,
  } }));
  await page.route("**/api/bookku/records", (route) => {
    savedRecord = route.request().postDataJSON();
    return route.fulfill({ json: {} });
  });
  await page.goto("/record/book");
  const status = page.locator(".bk-review-book-summary .bk-review-reading-state");
  await expect(status).toHaveText("완독");
  await expect(status).toHaveAttribute("data-completed", "true");
  const finish = page.getByRole("group", { name: "읽은 구간 조절" }).getByRole("button", { name: "완독", exact: true });
  await expect(finish).toBeVisible();
  await expect(finish).toBeDisabled();
  await expect(page.locator(".bk-review-legend")).toHaveCount(0);
  await expect(page.getByText(/완독률에는 이전 누적 기록/)).toHaveCount(0);
  const track = page.getByRole("img", { name: "읽은 구간 1~40쪽" });
  await expect(track.locator("span")).toHaveCount(1);
  await expect(track.locator("span")).toHaveAttribute("style", /inline-size: 100%/);
  await expect(page.locator(".bk-review-page-value")).toHaveCSS("border-top-width", "0px");
  await expect(page.getByRole("button", { name: "전체 쪽수 40쪽 수정" })).toHaveCSS("border-top-width", "1px");
  const readOn = page.getByRole("button", { name: /^읽은 날 / });
  const startPage = page.getByRole("textbox", { name: "1번 시작 쪽" });
  await expect(readOn).toHaveAccessibleName("읽은 날 2026-12-10");
  await expect(page.getByText("지난 기록 40쪽까지")).toHaveCount(0);
  await expect(startPage).toHaveValue("40");
  await expect(startPage).toHaveAttribute("readonly", "");
  await page.getByRole("button", { name: "+ 구간 추가" }).click();
  await page.getByRole("dialog", { name: /이미 완독/ }).getByRole("button", { name: "확인" }).click();
  await expect(page.locator(".bk-review-range")).toHaveCount(1);
  const decreaseStart = page.getByRole("button", { name: "1번 범위 시작 쪽 줄이기" });
  await decreaseStart.click();
  await expect(startPage).toHaveValue("39");
  await expect(startPage).toBeEditable();
  await expect(status).toHaveText("읽는 중");
  await expect(finish).toHaveAttribute("aria-pressed", "false");
  await expect(page.locator(".bk-review-meter strong")).toHaveText("98%");
  expect(savedRecord).toBeUndefined();
  await page.reload();
  await expect(status).toHaveText("완독");
  await decreaseStart.click();
  latestPage = 39;
  await page.getByRole("button", { name: "독서 기록 저장하기" }).click();
  await expect.poll(() => savedRecord).toMatchObject({ reopenAt: 40, pageRanges: [] });
  await page.waitForURL("**/books/book");
  await page.goto("/record/book");
  await expect(status).toHaveText("읽는 중");
  await readOn.click();
  const calendar = page.getByRole("dialog", { name: "읽은 날 선택" });
  await calendar.getByRole("button", { name: "이전 달" }).click();
  await calendar.getByRole("button", { name: "2026-11-25" }).click();
  await expect(page.getByText("출석과 코인은 읽은 날에 저장한 기록에 지급돼요.")).toHaveCount(0);
  await expect(page.getByText("지난 기록 20쪽까지")).toHaveCount(0);
  await expect(startPage).toHaveValue("35");
  const endPage = page.getByRole("textbox", { name: "1번 끝 쪽" });
  await startPage.fill("12");
  await expect(endPage).toHaveValue("12");
  await expect(page.getByRole("button", { name: "1번 범위 끝 쪽 줄이기" })).toBeDisabled();
  await endPage.fill("5");
  await endPage.blur();
  await expect(endPage).toHaveValue("12");
  await startPage.fill("1");
  await page.getByRole("button", { name: "1번 범위 끝 쪽 늘리기" }).click();
  await expect(endPage).toHaveValue("13");
  await endPage.fill("10");
  await page.getByRole("button", { name: "1번 범위 끝 쪽 줄이기" }).click();
  await expect(endPage).toHaveValue("9");
  await page.getByRole("button", { name: "1번 범위 끝 쪽 늘리기" }).click();
  await expect(page.getByText("쪽 (10쪽)", { exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "+ 구간 추가" }).click();
  await page.getByLabel("2번 시작 쪽", { exact: true }).fill("30");
  await page.getByLabel("2번 끝 쪽", { exact: true }).fill("40");
  await expect(page.locator(".bk-review-added")).toHaveText("+1쪽 읽음");
  await expect(status).toHaveText("완독");
  latestPage = 40;
  await page.getByRole("button", { name: "독서 기록 저장하기" }).click();
  await page.getByRole("button", { name: "그대로 기록하기" }).click();
  await expect(page.locator(".bk-story-reading-state")).toHaveText("완독");
  expect(savedRecord).toMatchObject({ readOn: "2026-11-25", pageRanges: [[1, 10], [30, 40]] });
  const story = page.getByRole("dialog", { name: "책 이야기" });
  await story.getByRole("link", { name: "기록하기", exact: true }).click();
  await expect(page.getByRole("button", { name: "완독", exact: true })).toBeDisabled();
  latestPage = 39;
  await page.goto("/record/book");
  await readOn.click();
  await calendar.getByRole("button", { name: "이전 달" }).click();
  await calendar.getByRole("button", { name: "2026-11-25" }).click();
  await startPage.fill("21");
  await endPage.fill("25");
  await page.getByRole("button", { name: "독서 기록 저장하기" }).click();
  await expect.poll(() => savedRecord).toMatchObject({ readOn: "2026-11-25", pageRanges: [[21, 25]] });
  await expect(story).toBeVisible();
  await page.goto("/record/book?edit=ranges");
  await expect(finish).toBeVisible();
  await expect(startPage).toHaveValue("1");
  await expect(page.getByLabel("2번 시작 쪽", { exact: true })).toHaveValue("30");
  await page.getByLabel("2번 끝 쪽", { exact: true }).fill("40");
  await page.getByRole("button", { name: "독서 기록 저장하기" }).click();
  await expect.poll(() => savedRecord).toMatchObject({ edit: true, id: "ranges", pageRanges: [[1, 10], [30, 40]] });
});

test("resizes only entered ranges and merges touching bars", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.route("**/api/features", (route) => route.fulfill({ json: { auth: true } }));
  await page.route("**/api/auth/me", (route) => route.fulfill({
    json: { user: { id: "reader", display_name: "Reader", role: "user" } },
  }));
  await page.route("**/api/bookku/visit", (route) => route.fulfill({ status: 204 }));
  await page.route("**/api/bookku", (route) => route.fulfill({ json: {
    books: [{ id: "book", title: "귀동이", total_pages: 44, current_page: 0, featured_slot: null }],
    records: [],
    furniture: [], room: {}, coins: 0, earnedDays: 0,
  } }));
  const requests: unknown[] = [];
  await page.route("**/api/bookku/records", (route) => {
    requests.push(route.request().postDataJSON());
    return route.fulfill({ json: {} });
  });
  await page.goto("/record/book");
  const bar = page.locator(".bk-range-slider");
  const end = page.getByLabel("1번 끝 쪽", { exact: true });
  async function point(n: number) {
    await bar.scrollIntoViewIfNeeded();
    const { x, y, width, height } = (await bar.boundingBox())!;
    return { x: x + (n - .5) * width / 44, y: y + height / 2 };
  }
  async function drag(a: number, b: number) {
    const from = await point(a);
    const to = await point(b);
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(to.x, to.y, { steps: 5 });
    await page.mouse.up();
  }
  const handles = page.getByRole("slider");
  await expect(end).toBeVisible();
  await expect(handles).toHaveCount(0);
  await end.fill("30");
  await expect(handles).toHaveCount(1);
  await drag(40, 35);
  await expect(end).toHaveValue("30");
  await expect(page.locator(".bk-review-range")).toHaveCount(1);
  await drag(2, 25);
  await expect(page.getByLabel("1번 시작 쪽", { exact: true })).toHaveValue("1");
  await expect(end).toHaveValue("25");
  const tap = await point(11);
  await page.touchscreen.tap(tap.x, tap.y);
  await expect(end).toHaveValue("11");
  await handles.press("ArrowLeft");
  await expect(end).toHaveValue("10");
  await page.getByRole("button", { name: "+ 구간 추가" }).click();
  await page.getByLabel("2번 시작 쪽", { exact: true }).fill("30");
  await drag(30, 40);
  await expect(page.getByLabel("2번 끝 쪽", { exact: true })).toHaveValue("40");
  await expect(handles).toHaveCount(3);
  await expect(page.getByRole("button", { name: "11~29쪽" })).toBeVisible();
  await drag(20, 25);
  await expect(page.locator(".bk-review-range")).toHaveCount(2);
  await drag(30, 22);
  await drag(40, 38);
  await drag(10, 13);
  await expect(page.getByRole("img", { name: "읽은 구간 1~13쪽, 22~38쪽" })).toBeVisible();
  await expect(page.getByRole("button", { name: "14~21쪽" })).toBeVisible();
  await drag(22, 14);
  await expect(handles).toHaveCount(1);
  await expect(page.getByText("아직 읽지 않은 구간")).toHaveCount(0);
  await expect(page.locator(".bk-review-range")).toHaveCount(1);
  await expect(end).toHaveValue("38");
  await drag(38, 12);
  await expect(end).toHaveValue("12");
  expect(requests).toHaveLength(0);
  await page.getByRole("button", { name: "독서 기록 저장하기" }).click();
  await expect(page.getByRole("dialog", { name: "책 이야기" })).toBeVisible();
  expect(requests).toEqual([expect.objectContaining({ pageRanges: [[1, 12]] })]);
  await expect(page.getByRole("slider")).toHaveCount(0);
});

test("suggests the furthest page, fills gaps and confirms rereading without double counting", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-13T12:00:00+09:00"));
  await page.route("**/api/features", (route) => route.fulfill({ json: { auth: true } }));
  await page.route("**/api/auth/me", (route) => route.fulfill({
    json: { user: { id: "reader", email: "reader@example.com", display_name: "Reader", role: "user" } },
  }));
  await page.route("**/api/bookku/visit", (route) => route.fulfill({ status: 204 }));
  const records = [
    { id: "a", book_id: "book", day: "2026-12-10", last_page: null, page_ranges: [[1, 20]] },
    { id: "b", book_id: "book", day: "2026-12-11", last_page: null, page_ranges: [[30, 40]] },
  ];
  await page.route("**/api/bookku", (route) => route.fulfill({ json: {
    books: [{ id: "book", title: "이어 읽기", total_pages: 100, current_page: 31 }],
    records, furniture: [], room: {}, coins: 0, earnedDays: 0,
  } }));
  let saved: unknown;
  await page.route("**/api/bookku/records", (route) => {
    saved = route.request().postDataJSON();
    return route.fulfill({ json: {} });
  });
  await page.goto("/record/book");
  const first = page.getByLabel("1번 시작 쪽");
  const last = page.getByLabel("1번 끝 쪽");
  const gaps = page.getByRole("group", { name: "아직 읽지 않은 구간" });
  await expect(first).toHaveValue("41");
  await expect(gaps.getByRole("button")).toHaveText(["21~29쪽"]);
  await expect(gaps.locator("summary")).toHaveCount(0);
  await gaps.getByRole("button", { name: "21~29쪽" }).click();
  await expect(first).toHaveValue("21");
  await expect(last).toHaveValue("29");
  await expect(gaps).toHaveCount(0);
  await first.fill("15");
  await last.fill("25");
  await expect(page.getByText("이미 기록한 6쪽은 추가 분량에서 제외했어요.")).toBeVisible();
  await expect(page.locator(".bk-review-added")).toHaveText("+5쪽 읽음");
  await page.getByRole("button", { name: "생각노트" }).click();
  const draft = page.getByLabel("책을 읽고 어떤 느낌이 들었나요?");
  await draft.fill("작성 중인 감상");
  await expect(page.getByRole("button", { name: "책 이야기", exact: true })).toHaveCount(0);
  await page.goto("/journal?day=2026-12-10");
  await expect(page.getByText("1~20쪽 읽었어요", { exact: true })).toBeVisible();
  await expect(page.locator(".bk-journal-record-title")).toHaveAttribute("href", "/record/book?edit=a");
  await page.goto("/books/book");
  await expect(page.getByRole("img", { name: "읽은 구간 1~20쪽, 30~40쪽" })).toBeVisible();
  await expect(page.locator(".bk-story-days > *")).toHaveText([
    "첫 독서일", "2026.12.10", "최근 독서일", "2026.12.11", "총 독서일수", "2일",
  ]);
  await expect(page.locator(".bk-story-reviews .bk-reading-card")).toHaveCount(0);
  await expect(page.locator(".bk-story-empty")).toBeVisible();
  await expect(page.getByText("쪽수만 기록한 내역")).toHaveCount(0);
  await expect(page.locator(".bk-story-content .bk-reading-card")).toHaveCount(0);
  await expect(page.getByText("작성 중인 감상")).toHaveCount(0);
  await page.getByRole("dialog", { name: "책 이야기" }).getByRole("link", { name: "기록하기", exact: true }).click();
  await expect(first).toHaveValue("41");
  expect(saved).toBeUndefined();
  await page.reload();
  await page.getByRole("button", { name: /^읽은 날 / }).click();
  await page.getByRole("button", { name: "2026-12-12" }).click();
  await expect(first).toHaveValue("41");
  await first.fill("50");
  await last.fill("60");
  await page.getByRole("button", { name: "+ 구간 추가" }).click();
  await page.getByLabel("2번 시작 쪽").fill("6");
  await page.getByLabel("2번 끝 쪽").fill("15");
  await expect(page.locator(".bk-review-meter strong")).toHaveText("42%");
  await expect(page.locator(".bk-review-added")).toHaveText("+11쪽 읽음");
  await expect(gaps.getByRole("button")).toHaveText(["21~29쪽", "41~49쪽"]);
  const submit = page.getByRole("button", { name: "독서 기록 저장하기" });
  await submit.click();
  const dialog = page.getByRole("dialog", { name: "이미 읽은 구간이에요" });
  await expect(dialog).toContainText("6~15쪽은 2026년 12월 10일에");
  await dialog.getByRole("button", { name: "다시 입력하기" }).click();
  expect(saved).toBeUndefined();
  await expect(last).toHaveValue("60");
  await submit.click();
  await dialog.getByRole("button", { name: "그대로 기록하기" }).click();
  await expect.poll(() => saved).toMatchObject({ readOn: "2026-12-12", pageRanges: [[6, 15], [50, 60]] });
  await expect(page.getByRole("dialog", { name: "책 이야기" })).toBeVisible();
  records.push({ id: "c", book_id: "book", day: "2026-12-12", last_page: null, page_ranges: [[50, 60]] },
    { id: "d", book_id: "book", day: "2026-12-13", last_page: null, page_ranges: [[6, 15]] });
  await page.goto("/record/book");
  await expect(first).toHaveValue("61");
  records.push({ id: "e", book_id: "book", day: "2026-12-13", last_page: null, page_ranges: [[61, 100]] });
  await page.reload();
  await expect(first).toHaveValue("21");
  await page.getByRole("button", { name: /^읽은 날 / }).click();
  await page.getByRole("button", { name: "2026-12-12" }).click();
  await expect(first).toHaveValue("61");
});

test("continues today's cumulative reading and counts quick input from the chosen start", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-10T12:00:00+09:00"));
  await page.route("**/api/features", (route) => route.fulfill({ json: { auth: true } }));
  await page.route("**/api/auth/me", (route) => route.fulfill({
    json: { user: { id: "reader", email: "reader@example.com", display_name: "Reader", role: "user" } },
  }));
  await page.route("**/api/bookku/visit", (route) => route.fulfill({ status: 204 }));
  await page.route("**/api/bookku", (route) => route.fulfill({ json: {
    books: [{ id: "book", title: "달빛 도서관", total_pages: 100, current_page: 20, legacy_page: 20, cover_url: "/test-cover.svg" }],
    records: [{ id: "legacy", book_id: "book", day: "2026-12-10", last_page: 20, page_ranges: [] }],
    furniture: [], room: {}, coins: 0, earnedDays: 0,
  } }));
  await page.route("**/api/bookku/records", (route) => route.fulfill({ json: {} }));
  await page.route("**/test-cover.svg", (route) => route.fulfill({
    contentType: "image/svg+xml", body: '<svg xmlns="http://www.w3.org/2000/svg" width="60" height="80"><rect width="60" height="80" fill="red"/></svg>',
  }));
  await page.goto("/record/book");
  const start = page.getByLabel("1번 시작 쪽");
  const end = page.getByLabel("1번 끝 쪽");
  const plusFive = page.getByRole("button", { name: "+5", exact: true });
  const coverFill = page.locator(".bk-review-book-summary .bk-cover-color");
  await expect(coverFill).toHaveAttribute("src", "/test-cover.svg");
  await expect(coverFill).toHaveCSS("clip-path", "inset(80% 0px 0px)");
  await expect(start).toHaveValue("21");
  await plusFive.click();
  await expect(coverFill).toHaveCSS("clip-path", "inset(75% 0px 0px)");
  await expect(end).toHaveValue("25");
  await expect(page.locator(".bk-review-meter strong")).toHaveText("25%");
  await expect(page.getByRole("img", { name: "읽은 구간 1~25쪽" })).toBeVisible();
  await start.fill("41");
  await plusFive.click();
  await expect(end).toHaveValue("45");
  await expect(page.locator(".bk-review-added")).toHaveText("+5쪽 읽음");
  await plusFive.click();
  await expect(end).toHaveValue("50");
  await page.getByRole("button", { name: "전체 쪽수 100쪽 수정" }).click();
  const total = page.getByRole("textbox", { name: "전체 쪽수" });
  await total.fill("49");
  await total.press("Enter");
  await expect(page.getByRole("alert")).toContainText("전체 쪽수는 읽은 쪽수(50쪽) 이상이어야 해요.");
  await total.press("Escape");
  await page.getByRole("button", { name: "완독", exact: true }).click();
  await expect(page.locator(".bk-review-added")).toHaveText("+80쪽 읽음");
  await expect(start).toHaveValue("21");
  const save = page.waitForRequest("**/api/bookku/records");
  await page.getByRole("button", { name: "독서 기록 저장하기" }).click();
  expect((await save).postDataJSON().pageRanges).toEqual([[21, 100]]);
  const story = page.getByRole("dialog", { name: "책 이야기" });
  await story.getByRole("link", { name: "기록하기", exact: true }).click();
  await page.getByRole("button", { name: "완독", exact: true }).click();
  const completion = page.waitForRequest("**/api/bookku/records");
  await page.getByRole("button", { name: "독서 기록 저장하기" }).click();
  expect((await completion).postDataJSON()).toMatchObject({ book: "book", pageRanges: [[21, 100]] });
});

test("previews only new pages and saves all gaps on the selected completion date", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await page.route(/\.(woff2?|ttf|otf)(\?.*)?$/, (route) => route.abort());
  await page.clock.setFixedTime(new Date("2026-12-10T12:00:00+09:00"));
  await page.route("**/api/features", (route) => route.fulfill({ json: { auth: true } }));
  await page.route("**/api/auth/me", (route) => route.fulfill({
    json: { user: { id: "reader", email: "reader@example.com", display_name: "Reader", role: "user" } },
  }));
  await page.route("**/api/bookku/visit", (route) => route.fulfill({ status: 204 }));
  await page.route("**/api/bookku", (route) => route.fulfill({ json: {
    books: [{ id: "book", title: "달빛 도서관", total_pages: 40, current_page: 15, legacy_page: 0, range_pages: 15 }],
    records: [{ id: "prior", book_id: "book", day: "2026-12-01", last_page: null, page_ranges: [[1, 10], [30, 34]] }],
    furniture: [], room: {}, coins: 0, earnedDays: 0,
  } }));
  let saved: unknown;
  await page.route("**/api/bookku/records", (route) => {
    saved = route.request().postDataJSON();
    return route.fulfill({ json: {} });
  });
  await page.goto("/record/book?edit=prior");
  const badge = page.locator(".bk-review-reading-state");
  await page.getByLabel("2번 끝 쪽").fill("40");
  await expect(badge).toHaveText("읽는 중");
  await page.getByRole("button", { name: "완독", exact: true }).click();
  await expect(page.locator(".bk-review-meter strong")).toHaveText("100%");
  await expect(badge).toHaveText("완독");
  await page.getByRole("button", { name: "완독", exact: true, pressed: true }).click();
  await expect(badge).toHaveText("읽는 중");
  await expect(page.getByLabel("2번 시작 쪽")).toHaveValue("30");
  await page.goto("/record/book");
  await page.getByRole("button", { name: /^읽은 날 / }).click();
  await page.getByRole("button", { name: "2026-12-09" }).click();
  await page.getByLabel("1번 시작 쪽").fill("9");
  await expect(page.locator(".bk-review-added")).toHaveCount(0);
  await page.getByRole("button", { name: "+20", exact: true }).click();
  await expect(page.getByLabel("1번 끝 쪽")).toHaveValue("28");
  await page.getByLabel("1번 끝 쪽").fill("15");
  await expect(page.locator(".bk-review-added")).toHaveText("+5쪽 읽음");
  await expect(page.locator(".bk-review-meter strong")).toHaveText("50%");
  const track = page.getByRole("img", { name: "읽은 구간 1~15쪽, 30~34쪽" });
  const highlights = track.locator("span");
  await expect(highlights).toHaveCount(2);
  await expect(highlights.last()).toHaveAttribute("style", /inset-inline-start: 72.5%; inline-size: 12.5%/);
  await expect(highlights.first()).toHaveCSS("background-color", "rgb(87, 116, 61)");
  await expect(highlights.last()).toHaveCSS("background-color", "rgb(87, 116, 61)");
  const header = (await page.locator(".bk-review-meter").boundingBox())!;
  expect((await track.boundingBox())!.y).toBeGreaterThan(header.y + header.height);
  const addRange = page.getByRole("button", { name: "+ 구간 추가" });
  const rows = page.locator(".bk-review-range");
  const deleteButtons = rows.getByRole("button", { name: /범위 삭제/ });
  await expect(rows).toHaveCount(1);
  await expect(deleteButtons).toHaveCount(0);
  await addRange.click();
  await expect(deleteButtons).toHaveCount(1);
  await expect(rows.first().locator("label")).toHaveText(["시작 쪽", "끝 쪽"]);
  await expect(rows.last().locator("label")).toHaveCount(0);
  const [firstStart, firstEnd, secondStart, secondEnd] = await rows.locator(".bk-review-page-stepper")
    .evaluateAll((controls) => controls.map((control) => control.getBoundingClientRect().toJSON()));
  expect(firstStart.x).toBeCloseTo(secondStart.x, 0);
  expect(firstEnd.x).toBeCloseTo(secondEnd.x, 0);
  expect(firstStart.width).toBeCloseTo(secondStart.width, 0);
  expect(firstEnd.width).toBeCloseTo(secondEnd.width, 0);
  expect((await deleteButtons.boundingBox())!.x).toBeGreaterThanOrEqual(secondEnd.right);
  await expect(rows.first().getByRole("button", { name: /범위 삭제/ })).toHaveCount(0);
  const actions = page.getByRole("group", { name: "읽은 구간 조절" });
  const buttons = await actions.getByRole("button").evaluateAll((items) => items.map((item) => item.getBoundingClientRect().y));
  expect(buttons).toHaveLength(6);
  expect(new Set(buttons).size).toBe(1);
  await actions.getByText("+5", { exact: true }).click();
  await expect(page.getByLabel("2번 시작 쪽")).toHaveValue("16");
  await expect(page.getByLabel("2번 끝 쪽")).toHaveValue("20");
  await expect(page.getByLabel("1번 끝 쪽")).toHaveValue("15");
  await actions.getByText("+30", { exact: true }).click();
  await expect(page.getByLabel("2번 끝 쪽")).toHaveValue("40");
  await expect(badge).toHaveText("완독");
  await actions.getByText("+5", { exact: true }).click();
  await page.getByRole("dialog", { name: /이미 완독/ }).getByRole("button", { name: "확인" }).click();
  await page.getByLabel("2번 시작 쪽", { exact: true }).fill("14");
  await page.getByLabel("2번 끝 쪽", { exact: true }).fill("20");
  await expect(page.locator(".bk-review-added")).toHaveText("+10쪽 읽음");
  await expect(addRange).toBeVisible();
  await addRange.click();
  await expect(deleteButtons).toHaveCount(2);
  await page.getByRole("button", { name: "3번 범위 삭제" }).click();
  await page.getByRole("button", { name: "2번 범위 삭제" }).click();
  await expect(rows).toHaveCount(1);
  await expect(deleteButtons).toHaveCount(0);
  await expect(page.getByLabel("1번 시작 쪽")).toHaveValue("9");
  await expect(page.getByLabel("1번 끝 쪽")).toHaveValue("15");
  await expect(page.locator(".bk-review-added")).toHaveText("+5쪽 읽음");
  await page.getByRole("button", { name: "완독", exact: true }).click();
  await expect(page.getByText("11~29쪽, 35~40쪽")).toBeVisible();
  const finishBox = (await page.getByRole("button", { name: "완독", exact: true, pressed: true }).boundingBox())!;
  const meterBox = (await page.locator(".bk-review-meter").boundingBox())!;
  expect(finishBox.y + finishBox.height).toBeLessThan(meterBox.y);
  expect(finishBox.x + finishBox.width).toBeCloseTo(meterBox.x + meterBox.width, 0);
  await expect(page.locator(".bk-review-meter strong")).toHaveText("100%");
  expect(saved).toBeUndefined();
  await page.getByRole("button", { name: "생각노트" }).click();
  await page.getByLabel("책을 읽고 어떤 느낌이 들었나요?").fill("다 읽었어요.");
  await page.getByRole("button", { name: "독서 기록 저장하기" }).click();
  await expect.poll(() => saved).toMatchObject({
    readOn: "2026-12-09", pageRanges: [[11, 29], [35, 40]], text: "다 읽었어요.",
  });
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
        { id: "finished", title: "별빛 도서관", author: "이수호 외 여러 작가와 번역가, 그림 작가, 편집자".repeat(3), total_pages: 40, current_page: 40 },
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
  const list = picker.locator(".bk-reading-list");
  expect(await list.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
  const author = list.locator('[data-status="complete"] .bk-reading-meta');
  expect(await author.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
  await expect(author).toHaveCSS("white-space", "nowrap");
  await expect(author).toHaveCSS("text-overflow", "ellipsis");
  const addBook = picker.getByRole("button", { name: "새 책 등록하기", exact: true });
  await expect(addBook).toBeVisible();
  const titleBounds = await picker.getByRole("heading", { name: "오늘 읽은 책 고르기" }).boundingBox();
  const addBounds = await addBook.boundingBox();
  const searchBounds = await picker.getByRole("textbox", { name: "책 제목이나 저자 검색" }).boundingBox();
  expect(addBounds!.y).toBeGreaterThanOrEqual(titleBounds!.y + titleBounds!.height);
  expect(addBounds!.y + addBounds!.height).toBeLessThanOrEqual(searchBounds!.y);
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
  const finishedCover = picker.getByRole("link", { name: /완독.*별빛 도서관/ }).locator(".bk-reading-cover");
  const celebration = finishedCover.locator(".bk-reading-celebration");
  await expect(celebration).toBeVisible();
  await expect.poll(() => celebration.evaluate((badge) => {
    const cover = badge.parentElement!.getBoundingClientRect();
    const bounds = badge.getBoundingClientRect();
    return bounds.left < cover.left && cover.left < bounds.right
      && bounds.top < cover.top && cover.top < bounds.bottom;
  })).toBe(true);
  await expect(picker.getByRole("link", { name: /달빛 도서관/ })).toHaveCount(0);
  await filters.getByRole("button", { name: "전체 (2)" }).click();
  await picker.getByRole("textbox", { name: "책 제목이나 저자 검색" }).fill("정민주");
  await expect(picker.getByRole("link", { name: /달빛 도서관.*0%/ })).toBeVisible();
  await expect(picker.getByRole("link", { name: /별빛 도서관/ })).toHaveCount(0);
  await picker.getByRole("button", { name: "검색어 지우기" }).click();
  await expect(picker.getByRole("link")).toHaveCount(2);
  await addBook.click();
  await expect(page.getByRole("dialog", { name: "새 책 등록하기" })).toBeVisible();
  await page.keyboard.press("Escape");
  await picker.getByRole("link", { name: /달빛 도서관/ }).click();
  await expect(page).toHaveURL(/\/record\/book$/);
  await expect(page.getByRole("heading", { name: "독서 기록하기" })).toBeVisible();
  await expect(page.locator(".bk-review-book-summary .bk-sample-cover .bk-cover-muted")).toBeVisible();
  const sampleFill = page.locator(".bk-review-book-summary .bk-cover-color");
  await expect(sampleFill).toHaveCSS("clip-path", "inset(100% 0px 0px)");
  const readingState = page.locator(".bk-review-reading-state");
  await expect(readingState).toHaveText("시작 전");
  const stateBox = (await readingState.boundingBox())!;
  const summaryBox = (await page.locator(".bk-review-book-summary").boundingBox())!;
  expect(stateBox.y).toBeCloseTo(summaryBox.y, 0);
  expect(stateBox.x + stateBox.width).toBeCloseTo(summaryBox.x + summaryBox.width, 0);
  await page.getByRole("button", { name: "생각노트" }).click();
  const pageField = page.getByLabel("1번 시작 쪽");
  await expect(pageField).toHaveValue("1");
  const readOn = page.getByRole("button", { name: /^읽은 날 / });
  const dateBox = (await readOn.boundingBox())!;
  const inputBox = (await pageField.boundingBox())!;
  const startLabel = page.getByText("시작 쪽", { exact: true });
  const endLabel = page.getByText("끝 쪽", { exact: true });
  await expect(startLabel).toBeVisible();
  await expect(endLabel).toBeVisible();
  const trackBox = (await page.locator(".bk-review-progress-track").boundingBox())!;
  await expect(page.locator(".bk-review-range-actions").getByRole("button", { name: "+ 구간 추가" })).toBeVisible();
  await expect(page.locator(".bk-review-range").getByText("쪽", { exact: true })).toHaveCount(0);
  const endBox = (await page.locator(".bk-review-page-stepper").last().boundingBox())!;
  const rangeBox = (await page.locator(".bk-review-range").boundingBox())!;
  expect(trackBox.y).toBeGreaterThan(rangeBox.y + rangeBox.height);
  expect(dateBox.y + dateBox.height).toBeLessThan(inputBox.y);
  expect((await startLabel.boundingBox())!.y).toBeLessThan(inputBox.y);
  expect((await endLabel.boundingBox())!.y).toBeLessThan(endBox.y);
  const startBox = (await page.locator(".bk-review-page-stepper").first().boundingBox())!;
  expect(startBox.x - rangeBox.x).toBeCloseTo(rangeBox.x + rangeBox.width - endBox.x - endBox.width, 0);
  await expect(page.locator(".bk-review-added")).toHaveCount(0);
  await page.getByRole("button", { name: "+20", exact: true }).click();
  const endInput = page.getByLabel("1번 끝 쪽");
  await expect(endInput).toHaveValue("20");
  await expect(readingState).toHaveText("읽는 중");
  await endInput.fill("60");
  await expect(endInput).toHaveValue("56");
  await expect(readingState).toHaveText("완독");
  await expect(sampleFill).toHaveCSS("clip-path", "inset(0% 0px 0px)");
  await expect(page.locator(".bk-review-finish")).toHaveCSS("background-color", "rgb(87, 116, 61)");
  await page.getByRole("button", { name: "1번 범위 끝 쪽 늘리기" }).click();
  await page.getByRole("dialog", { name: /이미 완독/ }).getByRole("button", { name: "확인" }).click();
  await page.getByRole("button", { name: "1번 범위 시작 쪽 줄이기" }).click();
  await expect(endInput).toHaveValue("55");
  await expect(sampleFill).toHaveCSS("clip-path", "inset(2% 0px 0px)");
  await expect(readingState).toHaveText("읽는 중");
  await endInput.clear();
  await expect(readingState).toHaveText("시작 전");
  await page.getByRole("button", { name: "+5", exact: true }).click();
  await page.getByRole("button", { name: "+10", exact: true }).click();
  await expect(page.locator(".bk-review-added")).toHaveText("+15쪽 읽음");
  await expect(page.locator(".bk-review-meter strong")).toHaveText("27%");
  const finishButton = page.getByRole("button", { name: "완독", exact: true });
  const finishColor = await finishButton.evaluate((button) => getComputedStyle(button).backgroundColor);
  await finishButton.click();
  await page.mouse.move(0, 0);
  await expect(finishButton).toHaveAttribute("aria-pressed", "true");
  await expect(sampleFill).toHaveCSS("clip-path", "inset(0% 0px 0px)");
  await expect(finishButton).not.toHaveCSS("background-color", finishColor);
  await expect(page.locator(".bk-review-meter strong")).toHaveText("100%");
  const notice = page.getByRole("dialog", { name: "이미 완독해서 더 추가할 수 없어요." });
  for (const name of ["+ 구간 추가", "+5", "+10", "+20", "+30"]) {
    await page.getByRole("button", { name, exact: true }).click();
    await notice.getByRole("button", { name: "확인" }).click();
    await expect(endInput).toHaveValue("56");
  }
  await finishButton.click();
  await page.mouse.move(0, 0);
  await expect(finishButton).toHaveAttribute("aria-pressed", "false");
  await expect(sampleFill).toHaveCSS("clip-path", "inset(73% 0px 0px)");
  await expect(finishButton).toHaveCSS("background-color", finishColor);
  await finishButton.click();
  await page.getByRole("button", { name: "1번 범위 시작 쪽 줄이기" }).click();
  await expect(finishButton).toHaveAttribute("aria-pressed", "false");
  await expect(readingState).toHaveText("읽는 중");
  await expect(page.getByLabel("1번 끝 쪽")).toHaveValue("15");
  await page.getByLabel("1번 끝 쪽").clear();
  await expect(page.locator(".bk-review-added")).toHaveCount(0);
  await expect(page.locator(".bk-review-page-stepper").first()).toHaveCSS("border-top-width", "1px");
  const noteSections = page.locator(".bk-review-note-content > :is(.bk-review-note-heading, .bk-review-entry, .bk-review-actions)");
  expect(await noteSections.evaluateAll((items) => items.map((item) => item.className)))
    .toEqual(["bk-review-note-heading", "bk-review-entry", "bk-review-actions"]);
  const questionToggle = page.getByRole("button", { name: "무엇을 쓸지 모르겠다면?" });
  await expect(questionToggle).toHaveCSS("text-decoration-line", "none");
  const promptIcon = questionToggle.locator(".bk-review-prompt-icon");
  await expect(promptIcon).toHaveText("🐻");
  await expect(promptIcon).toHaveCSS("color", "rgb(121, 82, 57)");
  await questionToggle.click();
  const prompts = page.locator("#review-prompts");
  const questions = prompts.getByRole("listitem");
  await expect(questions).toHaveCount(2);
  await expect.poll(() => questions.evaluateAll((items) =>
    Math.abs(items[0].getBoundingClientRect().height - items[1].getBoundingClientRect().height)
  )).toBeLessThan(1);
  for (const index of [0, 1]) {
    const refresh = questions.nth(index).getByRole("button", { name: `${index + 1}번 질문 새로고침` });
    await expect(refresh).toHaveText("↻");
    await expect(refresh).toHaveCSS("text-decoration-line", "none");
    const before = await questions.allTextContents();
    await refresh.click();
    await expect(questions.nth(1 - index)).toHaveText(before[1 - index]);
    await expect(questions.nth(index)).not.toHaveText(before[index]);
    await expect(questions.nth(index)).not.toHaveText(before[1 - index]);
  }
  await page.getByRole("button", { name: "질문 접기" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(nav).toBeInViewport({ ratio: 1 });
  const save = page.getByRole("button", { name: "독서 기록 저장하기" });
  await save.scrollIntoViewIfNeeded();
  await expect(save).toBeInViewport({ ratio: 1 });
  const mood = page.getByRole("group", { name: "감정 선택" }).getByRole("button", { name: "신나요" });
  await expect(mood).toHaveCSS("border-top-width", "0px");
  await mood.click();
  await expect(mood).toHaveAttribute("aria-pressed", "true");
  await expect(mood.locator("img")).toHaveCSS("background-color", "rgb(255, 240, 205)");
  await mood.click();
  await expect(mood).toHaveAttribute("aria-pressed", "false");
  const note = page.getByLabel("책을 읽고 어떤 느낌이 들었나요?");
  await note.fill("달빛이 기억에 남아요.");
  await page.getByRole("button", { name: "그림 그리기" }).click();
  const drawing = page.getByRole("dialog", { name: "그림 그리기" });
  await expect(drawing.getByText("달빛 도서관")).toHaveCount(0);
  await expect(drawing.getByLabel("그림 그리기 도화지")).toBeVisible();
  await expect(drawing.getByRole("heading", { name: "그림 그리기" })).toBeVisible();
  await expect(drawing).toBeInViewport({ ratio: 1 });
  const sheetBounds = (await drawing.boundingBox())!;
  expect(sheetBounds.y).toBeGreaterThan(0);
  expect(sheetBounds.y + sheetBounds.height).toBeCloseTo(560, 0);
  await expect(drawing.getByRole("button", { name: "뒤로", exact: true })).toHaveCount(0);
  const drawingClose = drawing.getByRole("button", { name: "닫기", exact: true });
  await expect(drawingClose).toHaveClass(/overlay-close-icon/);
  const closeBounds = (await drawingClose.boundingBox())!;
  expect(closeBounds.x).toBeGreaterThan(sheetBounds.x + sheetBounds.width / 2);
  await drawingClose.click();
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
  const photoBuffer = await readFile("frontend/public/icons/icon-192.png");
  const photoFiles = Array.from({ length: 6 }, (_, index) => ({
    name: `photo-${index + 1}.png`, mimeType: "image/png", buffer: photoBuffer,
  }));
  const photoInput = page.getByLabel("독서 사진");
  const photoLimit = page.getByRole("dialog", { name: "사진은 최대 5장까지 선택할 수 있어요." });
  await photoInput.setInputFiles(photoFiles);
  await expect(photoLimit).toBeVisible();
  await photoLimit.getByRole("button", { name: "확인" }).click();
  await expect(page.getByAltText(/^첨부 사진/)).toHaveCount(0);
  await photoInput.setInputFiles(photoFiles.slice(0, 3));
  await expect(page.getByRole("button", { name: "사진 1 보기" })).toHaveAttribute("aria-pressed", "true");
  await photoInput.setInputFiles(photoFiles.slice(3, 5));
  await expect(page.getByRole("button", { name: "사진 4 보기" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByAltText("첨부 사진 4")).toBeInViewport();
  await expect(page.getByAltText(/^첨부 사진/)).toHaveCount(5);
  await page.getByRole("button", { name: "그림 그리기" }).click();
  await drawing.getByLabel("그림 그리기 도화지").click({ position: { x: 60, y: 60 } });
  await drawing.getByRole("button", { name: "그림 첨부하기" }).click();
  await expect(page.getByRole("button", { name: "그림 보기" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByAltText("첨부 그림")).toBeInViewport();
  await page.getByRole("button", { name: "사진 첨부" }).click();
  await expect(photoLimit).toBeVisible();
  await photoLimit.getByRole("button", { name: "확인" }).click();
  await expect(page.getByAltText(/^첨부 사진/)).toHaveCount(5);
  await expect(note).toHaveValue("달빛이 기억에 남아요.");
  await expect(nav).toBeInViewport({ ratio: 1 });
  const backButton = page.getByRole("button", { name: "뒤로", exact: true });
  await expect(backButton).toHaveText("");
  await expect(backButton).toHaveCSS("border-top-left-radius", "50%");
  const backBox = (await backButton.boundingBox())!;
  expect(backBox.width).toBeCloseTo(backBox.height, 0);
  await backButton.click();
  await expect(page).toHaveURL(/\/record$/);
  await expect(picker).toBeVisible();
  await picker.getByRole("button", { name: "닫기", exact: true }).click();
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
  const books: { id: string; title: string; author: string; total_pages: number; current_page: number; cover_id: null }[] = [];
  await page.route("**/api/features", (route) => route.fulfill({ json: { auth: true } }));
  await page.route("**/api/auth/me", (route) => route.fulfill({ json: { user } }));
  await page.route("**/api/bookku/visit", (route) => route.fulfill({ json: {} }));
  await page.route("**/api/bookku", (route) => route.fulfill({
    json: { books, records: [], furniture: [], room: {}, coins: 0, earnedDays: 0 },
  }));
  await page.route("**/api/bookku/books", (route) => {
    const { id, title, author, pages } = route.request().postDataJSON();
    books.unshift({ id, title, author, total_pages: pages, current_page: 0, cover_id: null });
    return route.fulfill({ json: {} });
  });

  await page.route("**/api/bookku/books/remove", async (route) => {
    expect(route.request().postDataJSON()).toEqual({ book: books[0].id });
    books.shift();
    await route.fulfill({ status: 204 });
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

  books.push(...Array.from({ length: 20 }, (_, index) => ({
    id: `shelf-${index}`, title: `등록된 책 ${index + 1}`, author: "", total_pages: 80, current_page: 0, cover_id: null,
  })));
  await page.reload();
  await expect(page.getByRole("group", { name: "책장 페이지 이동" })).toContainText("1 / 3");
  await expect(add).toBeVisible();
  await expect(page.locator(".bk-book-grid").getByRole("link")).toHaveCount(8);
  await expect(page.getByRole("link", { name: "등록된 책 8", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "다음 책장" }).click();
  await expect(page.getByRole("link", { name: "등록된 책 9", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "이전 책장" }).click();
  await add.click();
  await expect(dialog).toBeVisible();
  await dialog.getByLabel("책 제목").fill("별빛 도서관");
  await dialog.getByLabel("전체 쪽수").fill("80");
  await dialog.getByRole("button", { name: "책 등록하기" }).click();
  await expect(dialog).toBeHidden();
  await expect(page).toHaveURL(/\/books$/);
  const book = page.getByRole("link", { name: "별빛 도서관" });
  const cover = book.locator(".bk-cover");
  await expect(cover).toHaveText("별빛 도서관");
  await expect.poll(() => cover.locator("img").evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);
  const fold = (element: Element) => getComputedStyle(element, "::after").backgroundImage;
  expect(await cover.evaluate(fold)).toMatch(/^linear-gradient/);
  const coverSrc = await cover.locator("img").getAttribute("src");
  await book.click();
  const storyCover = page.getByRole("dialog", { name: "책 이야기" }).locator(".bk-detail-cover .bk-sample-cover");
  await expect(storyCover.locator("img")).toHaveAttribute("src", coverSrc!);
  expect(await storyCover.evaluate(fold)).toMatch(/^linear-gradient/);
  const story = page.getByRole("dialog", { name: "책 이야기" });
  await expect(story.locator(".bk-story-reviews").getByRole("link", { name: "기록하기", exact: true })).toBeVisible();
  const remove = story.getByRole("button", { name: "책 삭제하기" });
  await remove.click();
  const confirm = page.getByRole("dialog", { name: "책을 삭제할까요?" });
  await confirm.getByRole("button", { name: "취소", exact: true }).click();
  await expect(story).toBeVisible();
  await remove.click();
  await confirm.getByRole("button", { name: "삭제", exact: true }).click();
  await expect(page).toHaveURL(/\/books$/);
  await expect(book).toHaveCount(0);
});

test("deletes a book from its bookshelf cover", async ({ page }) => {
  const books = [
    { id: "starlight", title: "별빛 도서관", current_page: 10, total_pages: 60, featured_slot: 1 },
    { id: "moonlight", title: "달빛 서점", current_page: 0, total_pages: 80, featured_slot: null },
  ];
  let removalCount = 0;
  await page.route("**/api/features", (route) => route.fulfill({ json: { auth: true } }));
  await page.route("**/api/auth/me", (route) => route.fulfill({
    json: { user: { id: "reader", email: "reader@example.com", display_name: "Reader", role: "user" } },
  }));
  await page.route("**/api/bookku/visit", (route) => route.fulfill({ status: 204 }));
  await page.route("**/api/bookku", (route) => route.fulfill({
    json: { books, records: [], furniture: [], room: {}, coins: 0, earnedDays: 0 },
  }));
  await page.route("**/api/bookku/books/remove", (route) => {
    expect(route.request().postDataJSON()).toEqual({ book: "starlight" });
    removalCount++;
    books.shift();
    return route.fulfill({ status: 204 });
  });

  await page.goto("/books");
  const shelf = page.locator(".bk-book-grid");
  const remove = shelf.getByRole("button", { name: "별빛 도서관 삭제하기" });
  const confirm = page.getByRole("dialog", { name: "책을 삭제할까요?" });
  const cover = shelf.getByRole("link", { name: "별빛 도서관" }).locator(".bk-cover");
  for (const viewport of [{ width: 375, height: 812 }, { width: 1280, height: 900 }]) {
    await page.setViewportSize(viewport);
    await expect.poll(async () => {
      const [coverBox, buttonBox] = await Promise.all([cover.boundingBox(), remove.boundingBox()]);
      if (!coverBox || !buttonBox) return Infinity;
      return Math.hypot(
        buttonBox.x + buttonBox.width / 2 - (coverBox.x + coverBox.width),
        buttonBox.y + buttonBox.height / 2 - coverBox.y,
      );
    }).toBeLessThan(1);
  }

  await remove.click();
  await expect(confirm.getByText("독서 기록도 함께 삭제돼요", { exact: true })).toBeVisible();
  await confirm.getByRole("button", { name: "취소", exact: true }).click();
  await expect(remove).toBeEnabled();
  expect(removalCount).toBe(0);

  await remove.click();
  await confirm.getByRole("button", { name: "삭제", exact: true }).click();
  await expect(remove).toHaveCount(0);
  await expect(shelf.getByRole("link", { name: "별빛 도서관" })).toHaveCount(0);
  await expect(shelf.getByRole("link", { name: "달빛 서점" })).toBeVisible();
  await expect(page).toHaveURL(/\/books$/);
  expect(removalCount).toBe(1);
});

test("shows concept progress and previews a collected item in the cafe", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.route("**/api/features", (route) => route.fulfill({ json: { auth: true } }));
  await page.route("**/api/auth/me", (route) => route.fulfill({
    json: { user: { id: "reader", email: "reader@example.com", display_name: "Reader", role: "user" } },
  }));
  await page.route("**/api/bookku/visit", (route) => route.fulfill({ status: 204 }));
  const rug = { id: "collection-emerald-rug", name: "에메랄드 러그", category: "rug", collection: "emerald", collection_position: 1, owned: true };
  const table = { id: "collection-emerald-table", name: "에메랄드 테이블", category: "table", collection: "emerald", collection_position: 2, owned: false };
  const aladdin = { id: "collection-aladdin-rug", name: "알라딘 러그", category: "rug", collection: "aladdin", collection_position: 3, owned: false };
  const book = { id: "collection-book", title: "별빛 도서관", total_pages: 23, current_page: 0 };
  await page.route("**/api/bookku/records", (route) => {
    table.owned = true;
    return route.fulfill({ json: { rewards: [], coins: 0, furnitureReward: { id: table.id, name: table.name } } });
  });
  await page.route("**/api/bookku", (route) => route.fulfill({ json: {
    furniture: [rug, table, aladdin].map((item) => ({ ...item, price: 0, color: "#27865d", attendance_required: 0 })),
    collection: { nextPosition: table.owned ? 3 : 2, steps: table.owned ? 0 : 2, awardedToday: table.owned },
    books: [book], records: [], room: {}, coins: 0, earnedDays: 12,
  } }));

  await page.goto("/decorate");
  await expect(page.getByRole("link", { name: "상점", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "컨셉 수집" })).toHaveCount(0);
  await page.goto("/decorate/collection");
  await expect(page.getByRole("heading", { name: "컨셉 수집" })).toBeVisible();
  const next = page.getByRole("region", { name: "다음 가구" });
  await expect(next.getByText("에메랄드 테이블")).toBeVisible();
  await expect(next.getByRole("progressbar")).toHaveAttribute("value", "2");
  await page.locator("summary").filter({ hasText: "알라딘" }).click();
  await expect(page.getByText("에메랄드 가구를 모두 모으면 열려요.")).toBeVisible();
  await page.getByRole("link", { name: "에메랄드 러그" }).click();
  await expect(page).toHaveURL(/\/decorate$/);
  await expect(page.locator(".bk-editor-scene [data-furniture='collection-emerald-rug']")).toBeVisible();

  await page.goto("/record/collection-book?mode=reflection");
  await page.getByRole("textbox", { name: "책을 읽고 어떤 느낌이 들었나요?" }).fill("새 가구를 받은 날");
  await page.getByRole("button", { name: "독서 기록 저장하기" }).click();
  const reward = page.getByRole("dialog", { name: "가구를 받았어요!" });
  await expect(reward.getByText("에메랄드 테이블 받았어요.")).toBeVisible();
  await reward.getByRole("link", { name: "내 가구 보기" }).click();
  await expect(page.locator(".bk-editor-scene [data-furniture='collection-emerald-table']")).toBeVisible();
});

test("shows purchase confirmation with links to the inventory and continued shopping", async ({ page }) => {
  const furniture = [
    { id: "shelf-frog-pond", name: "개구리 연못 책장", category: "shelf", price: 2700 },
    { id: "table-honey", name: "꿀빛 테이블", category: "table", price: 1800 },
  ].map((item) => ({ ...item, owned: false, shop_archived: false, attendance_required: 0, color: "#ead5bc" }));
  let coins = 4500;
  await page.route("**/api/features", (route) => route.fulfill({ json: { auth: true } }));
  await page.route("**/api/auth/me", (route) => route.fulfill({
    json: { user: { id: "reader", email: "reader@example.com", display_name: "Reader", role: "user" } },
  }));
  await page.route("**/api/bookku", (route) => route.fulfill({ json: { furniture, coins, books: [], records: [], room: {} } }));
  await page.route("**/api/bookku/furniture/buy", (route) => {
    const item = furniture.find(({ id }) => id === route.request().postDataJSON().item);
    if (!item || item.owned) return route.fulfill({ status: 400 });
    item.owned = true;
    coins -= item.price;
    return route.fulfill({ json: {} });
  });

  await page.goto("/decorate/shop");
  const complete = page.getByRole("dialog", { name: "가구 구매 완료" });
  for (const item of furniture) {
    if (item.category === "table") await page.getByRole("button", { name: "테이블", exact: true }).click();
    const product = page.getByRole("article").filter({ has: page.getByRole("heading", { name: item.name }) });
    await expect(product.locator(".bk-product-status")).toHaveText(item.price.toLocaleString("ko-KR"));
    await product.getByRole("button", { name: "구매하기", exact: true }).click();
    await page.getByRole("dialog", { name: "가구를 구매할까요?" }).getByRole("button", { name: "구매하기" }).click();
    await expect(complete.getByText("내 가구에서 확인하세요.", { exact: true })).toBeVisible();
    await expect(complete.getByText(`${item.name} 구매를 완료했어요.`, { exact: true })).toHaveCount(0);
    await expect(complete.locator("img.bk-purchase-complete-art")).toHaveAttribute("src", /modal-furniture-purchase/);
    if (item.category === "shelf") {
      await complete.getByRole("button", { name: "쇼핑 더하기" }).click();
      await expect(complete).toHaveCount(0);
      await expect(page).toHaveURL(/\/decorate\/shop$/);
      await expect(page.getByText("보유 중", { exact: false })).toBeVisible();
    }
  }

  await complete.getByRole("button", { name: "내 북카페 꾸미기" }).click();
  await expect(page).toHaveURL(/\/decorate$/);
  await expect(page.getByRole("region", { name: "보유한 가구 선택" }).getByRole("button", { name: "꿀빛 테이블" })).toBeVisible();
});

test("opens the cafe editor before the shop and saves an owned furniture preview", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  const shelves = [
    { id: "shelf-basic", name: "기본 원목", owned: true, price: 0 },
    { id: "shelf-frog-pond", name: "개구리 연못 책장", owned: true, price: 30 },
    { id: "shelf-green", name: "민트 구름", owned: false, price: 30 },
    { id: "shelf-blue", name: "무지개", owned: false, price: 40 },
    { id: "shelf-purple", name: "별빛", owned: false, price: 0, attendance_required: 30 },
    { id: "shelf-violet", name: "보라 책장", owned: false, price: 180 },
  ].map((item) => ({ category: "shelf", color: "#d78d71", attendance_required: 0, shop_archived: item.id === "shelf-frog-pond" ? true : undefined, ...item }));
  const furniture = [...shelves, {
    id: "table-basic", name: "원목 테이블", category: "table", color: "#ead5bc", owned: true, price: 0, attendance_required: 0,
  }, {
    id: "awning-basic", name: "기본 어닝", category: "awning", color: "#ead5bc", owned: true, price: 0, attendance_required: 0,
  }, {
    id: "ornament-cat", name: "고양이 소품", category: "ornament", color: "#ead5bc", owned: true, price: 60, attendance_required: 0,
  }, {
    id: "light-basic", name: "따뜻한 조명", category: "ornament", color: "#f8cf7f", owned: true, price: 60, attendance_required: 0,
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
  await expect(roomPreview.locator(".bk-shelf-lights img").first()).toHaveAttribute("src", /light-basic-room(?:-[^/]+)?\.png/);
  await expect(roomPreview.getByText("오늘도 책 읽기")).toHaveCount(0);
  await expect(roomPreview.locator(".bk-room-art-plant, .bk-room-art-light")).toHaveCount(0);
  await expect(roomPreview.locator(".bk-room-trim-awning")).toHaveAttribute("src", /awning-basic-room(?:-[^/]+)?\.webp/);
  await expect(roomPreview.locator(".bk-room-trim-signboard")).toHaveAttribute("src", /signboard-basic-room(?:-[^/]+)?\.webp/);
  await expect(page.getByRole("button", { name: "별빛", exact: true })).toHaveCount(0);
  await expect(page.locator(".bk-decorate-controls")).toHaveCount(0);
  const editorCategories = page.getByRole("group", { name: "가구 종류" });
  await expect(editorCategories.getByRole("button", { name: "버튼", exact: true })).toHaveCount(0);
  await expect(editorCategories.getByRole("button", { name: "책장", exact: true }).locator("img")).toBeVisible();
  await expect(editorCategories.locator(".bk-category-scroll-track")).toBeVisible();
  await expect(editorCategories.getByRole("button", { name: "다음 가구 종류" })).toBeDisabled();
  await expect(editorCategories.getByRole("button", { name: "소파", exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "지금 모습 저장하기" })).toBeDisabled();
  await editorCategories.getByRole("button", { name: "책장", exact: true }).click();
  const shelfImage = page.locator(".bk-room-shelf");
  await expect(shelfImage).toHaveCSS("background-image", /shelf-basic-room/);
  const frogShelfOption = page.getByRole("button", { name: "개구리 연못 책장", exact: true });
  const frogShelfThumbnail = await frogShelfOption.locator("img").evaluate((image: HTMLImageElement) => image.src);
  await frogShelfOption.click();
  await expect(shelfImage).toHaveCSS("background-image", /shelf-frog-pond-room/);
  await expect(shelfImage).toHaveCSS("background-image", `url("${frogShelfThumbnail}")`);
  await expect(shelfImage.locator(".bk-shelf-lights img")).toHaveCount(6);
  await page.getByRole("link", { name: "상점", exact: true }).click();
  await expect(page).toHaveURL(/\/decorate\/shop$/);
  const categories = page.getByRole("group", { name: "가구 종류" });
  await expect(page.locator(".bk-shop-grid article:not(.bk-product-locked)").getByRole("heading")).toHaveText(["기본 원목"]);
  const lockedShelves = page.locator(".bk-shop-grid .bk-product-locked");
  const pagination = page.getByRole("navigation", { name: "상점 페이지" });
  const firstPage = pagination.getByRole("button", { name: "1", exact: true });
  const secondPage = pagination.getByRole("button", { name: "2", exact: true });
  await expect(pagination.getByRole("button")).toHaveText(["1", "2"]);
  await expect(firstPage).toHaveAttribute("aria-current", "page");
  await expect(lockedShelves).toHaveCount(7);
  const aladdinShelf = lockedShelves.filter({ has: page.getByRole("heading", { name: "알라딘 책장", exact: true }) });
  const lockedButton = aladdinShelf.getByRole("button", { name: "잠김", exact: true });
  await expect(lockedButton).toHaveClass("bk-chip");
  await expect(lockedButton).toBeDisabled();
  await expect(aladdinShelf.locator(".bk-product-status")).toHaveText("180코인");
  await expect(aladdinShelf.locator(".bk-product-title .bk-product-leaf img")).toHaveCount(2);
  await expect(aladdinShelf.locator(".bk-product-locked-art img")).toHaveCSS("opacity", "0.4");
  await expect(aladdinShelf.locator(".bk-product-lock")).toBeVisible();
  await expect(aladdinShelf.getByRole("button", { name: "구매하기" })).toHaveCount(0);
  await expect(page.locator(".bk-product-reward")).toHaveCount(0);
  await expect(categories.getByRole("button", { name: "버튼", exact: true })).toHaveCount(0);
  await secondPage.click();
  await expect(secondPage).toHaveAttribute("aria-current", "page");
  await expect(lockedShelves).toHaveCount(5);
  await firstPage.click();
  await expect(aladdinShelf).toBeVisible();
  await secondPage.click();
  await categories.getByRole("button", { name: "소품", exact: true }).click();
  await expect(pagination).toHaveCount(0);
  await expect(page.locator(".bk-shop-grid article").getByRole("heading")).toHaveText(["고양이 소품"]);
  await categories.getByRole("button", { name: "책장", exact: true }).click();
  await expect(firstPage).toHaveAttribute("aria-current", "page");
  await categories.getByRole("button", { name: "소품", exact: true }).click();
  const decorateLink = page.getByRole("link", { name: "내 북카페 꾸미기", exact: true });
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
  await frogShelfOption.click();
  await expect(shelfImage).toHaveCSS("background-image", /shelf-frog-pond-room/);
  const saved = page.waitForResponse("**/api/bookku/furniture/apply");
  await page.getByRole("button", { name: "지금 모습 저장하기" }).click();
  expect((await saved).status()).toBe(204);
  expect(room.shelf).toBe("shelf-frog-pond");
  await page.reload();
  await expect(shelfImage).toHaveCSS("background-image", /shelf-frog-pond-room/);
  await expect(shelfImage.locator(".bk-shelf-lights img")).toHaveCount(6);

  await page.getByRole("link", { name: "상점", exact: true }).click();
  await page.getByRole("button", { name: "어닝", exact: true }).click();
  await page.getByRole("article").filter({ hasText: "기본 어닝" }).getByRole("link", { name: "미리보기" }).click();
  const awning = page.locator(".bk-room-trim-awning");
  await expect(awning).toBeVisible();
  await expect(awning).toHaveJSProperty("complete", true);
  await page.getByRole("button", { name: "지금 모습 저장하기" }).click();
  await expect(page.getByText("북카페를 꾸몄어요.")).toBeVisible();
  await page.getByRole("link", { name: "상점", exact: true }).click();
  await page.getByRole("link", { name: "내 북카페로!", exact: true }).click();
  await expect(page).toHaveURL(/\/decorate$/);
  await expect(page.getByRole("heading", { name: "미리보기", exact: true })).toBeVisible();
  await expect(awning).toBeVisible();
  await expect(awning).toHaveAttribute("src", /awning-basic-room(?:-[^/]+)?\.webp/);
  await expect(shelfImage).toHaveCSS("background-image", /shelf-frog-pond-room/);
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
  const light = roomPreview.locator('[data-furniture="light-basic"]');
  const roomInterior = roomPreview.locator(".bk-room-interior");
  await light.scrollIntoViewIfNeeded();
  const itemBox = await light.boundingBox();
  const previewBox = await roomPreview.boundingBox();
  if (!itemBox || !previewBox) throw new Error("Light or room preview is missing");
  const y = itemBox.y + itemBox.height / 2;
  await page.mouse.move(itemBox.x + itemBox.width / 2, y);
  await page.mouse.down();
  await page.mouse.move(previewBox.x + previewBox.width * 0.75, y);
  await page.mouse.up();
  await page.getByRole("button", { name: "지금 모습 저장하기" }).click();
  await expect.poll(() => roomPositions.ornament?.x).toBeGreaterThan(50);
  await light.scrollIntoViewIfNeeded();
  const lightBox = await light.boundingBox();
  const roomBox = await roomInterior.boundingBox();
  if (!lightBox || !roomBox) throw new Error("Light or room interior is missing");
  const lightX = lightBox.x + lightBox.width / 2;
  await page.mouse.move(lightX, lightBox.y + lightBox.height / 2);
  await page.mouse.down();
  await page.mouse.move(lightX, Math.max(0, roomBox.y - 30));
  await page.mouse.up();
  await expect.poll(async () => (await light.boundingBox())?.y ?? 0).toBeGreaterThanOrEqual(roomBox.y - 1);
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

test("journal shows the monthly summary first and entries for the selected date", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 844 });
  const bookTitle = "별빛 도서관에서 만난 오래된 책과 그 안에 숨겨진 이야기";
  await page.clock.setFixedTime(new Date("2026-11-25T03:00:00Z"));
  await page.route("**/api/features", (route) => route.fulfill({ json: { auth: true } }));
  await page.route("**/api/auth/me", (route) => route.fulfill({
    json: { user: { id: "reader", email: "reader@example.invalid", display_name: "Reader", role: "user" } },
  }));
  await page.route("**/api/bookku/visit", (route) => route.fulfill({ status: 204 }));
  await page.route("**/api/bookku/images/journal-*", (route) => route.fulfill({
    contentType: "image/svg+xml",
    body: '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="240"><rect width="320" height="240" fill="tan"/></svg>',
  }));
  await page.route("**/api/bookku", (route) => route.fulfill({ json: {
    books: [{ id: "book", title: bookTitle, current_page: 0, total_pages: 60 }],
    records: [{ id: "note", book_id: "book", day: "2026-11-24", pages_read: 0, last_page: null,
      text: "쪽수를 지운 뒤에도 남은 일기\n#책추천 #별빛_도서관", mood: "슬퍼요",
      drawing_id: "journal-drawing", photo_id: "journal-photo" },
      { id: "progress", book_id: "book", day: "2026-11-24", pages_read: 16, last_page: 24, text: "" },
      { id: "reflection", book_id: "book", day: "2026-11-24", pages_read: 0, last_page: null,
        reflection_page: 8, text: "앞부분 감상" }],
    furniture: [
      { id: "shelf-purple", name: "별빛 책장", category: "shelf", owned: true, attendance_required: 1 },
      { id: "shelf-pink", name: "분홍 책장", category: "shelf", owned: false, attendance_required: 20 },
    ],
    room: {}, coins: 15, earnedDays: 1, attendanceDays: ["2026-11-24"],
    coinHistory: [{ kind: "attendance", day: "2026-11-24", coins: 10 }, { kind: "reflection", day: "2026-11-24", coins: 5 }],
  } }));

  await page.goto("/journal?day=2026-11-31&view=all");
  await expect(page.getByRole("button", { name: "2026-11-25" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("button", { name: "다음 달" })).toBeDisabled();
  const addReading = page.getByRole("link", { name: "기록 추가", exact: true });
  await expect(addReading).toBeVisible();
  await expect(page.getByText("이번 달 출석", { exact: true }).locator("..")).toContainText("1일");
  await expect(page.locator(".bk-journal > :first-child")).toHaveClass("bk-journal-month-summary");
  await expect(page.getByText("쪽수를 지운 뒤에도 남은 일기")).toHaveCount(0);
  const recordedDay = page.getByRole("button", { name: "2026-11-24 기록 있음", exact: true });
  await expect(recordedDay).toHaveAttribute("data-has-record", "true");
  await expect(recordedDay.locator("img")).toHaveCount(0);
  await recordedDay.click();
  await expect(addReading).toHaveAttribute("href", "/record");
  await expect(page.getByText("쪽수를 지운 뒤에도 남은 일기")).toBeVisible();
  const records = page.getByRole("region", { name: "11월 24일 독서기록" });
  await expect(records).toBeInViewport();
  await expect(records.getByText("총 16쪽 읽음")).toBeVisible();
  const progress = records.getByRole("article").filter({ hasText: "24쪽까지 읽었어요" });
  const title = progress.getByText(bookTitle, { exact: true });
  await expect(title).toHaveCSS("text-overflow", "ellipsis");
  await expect.poll(() => title.evaluate((element) => element.scrollWidth > element.clientWidth)).toBe(true);
  const cardRight = await progress.evaluate((element) => element.getBoundingClientRect().right);
  expect(await title.evaluate((element) => element.getBoundingClientRect().right)).toBeLessThan(cardRight);
  await expect(progress.locator(".bk-journal-page-bookmark")).toHaveText("24쪽까지 읽었어요");
  await expect(records.getByText("8쪽에 남긴 감상")).toBeVisible();
  const post = records.getByRole("article").filter({ hasText: "쪽수를 지운 뒤에도 남은 일기" });
  await expect(post.locator(".bk-journal-page-bookmark")).toHaveCount(0);
  const mood = post.locator(".bk-journal-record-emotion");
  await expect(mood.locator("img")).toBeVisible();
  await expect(mood.getByText("슬퍼요", { exact: true })).toBeVisible();
  const photoPage = post.getByRole("button", { name: "사진 보기" });
  const drawingPage = post.getByRole("button", { name: "그림 보기" });
  await expect(drawingPage).toHaveAttribute("aria-pressed", "true");
  await expect(post.getByRole("list", { name: "감상 태그" }).getByRole("listitem")).toHaveText(["#책추천", "#별빛_도서관"]);
  const attachments = post.locator(".bk-story-attachments");
  const cardBounds = (await post.boundingBox())!;
  const photoBounds = (await attachments.boundingBox())!;
  expect(photoBounds.x).toBeGreaterThan(cardBounds.x);
  expect(photoBounds.x + photoBounds.width).toBeLessThan(cardBounds.x + cardBounds.width);
  await attachments.evaluate((track) => track.scrollTo({ left: track.clientWidth }));
  await expect(photoPage).toHaveAttribute("aria-pressed", "true");
  await drawingPage.click();
  await expect(drawingPage).toHaveAttribute("aria-pressed", "true");
  await photoPage.click();
  await expect(photoPage).toHaveAttribute("aria-pressed", "true");
  await post.getByRole("button", { name: "사진 확대" }).click();
  const zoom = page.getByRole("dialog", { name: "사진", exact: true });
  await expect(zoom.getByAltText("사진")).toBeVisible();
  await zoom.getByRole("button", { name: "닫기" }).click();
  await expect(page.getByText("획득 코인 +15")).toHaveCount(0);
  await page.getByRole("button", { name: "오늘로" }).click();
  await page.getByRole("button", { name: "최근 기록 보기" }).click();
  await expect(records).toBeVisible();
  await expect(post.getByRole("button", { name: "기록 메뉴" })).toHaveCount(0);
  await post.click({ position: { x: 8, y: 8 } });
  await expect(page).toHaveURL(/edit=note$/);
  await expect(page.getByRole("heading", { name: "독서 기록 수정" })).toBeVisible();
  await page.goBack();
  await expect(records).toBeVisible();

  await page.getByRole("button", { name: "이전 달" }).click();
  await expect(page.getByRole("heading", { name: "2026년 10월" })).toBeVisible();
  const centers = await page.locator(".bk-journal-calendar header :is(button, h2)").evaluateAll(
    (elements) => elements.map((element) => {
      const { top, height } = element.getBoundingClientRect();
      return top + height / 2;
    }),
  );
  expect(centers).toHaveLength(4);
  expect(Math.max(...centers) - Math.min(...centers)).toBeLessThan(1);
  await expect(addReading).toBeVisible();
  await page.getByRole("button", { name: "오늘로" }).click();
  await expect(page.getByRole("link", { name: "독서 기록하기" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "11월 25일 독서기록" })).toBeVisible();
  await expect(page.getByText("아직 오늘의 독서 기록이 없어요.")).toBeVisible();
  await expect(page.getByText("쪽수를 지운 뒤에도 남은 일기")).toHaveCount(0);

  await expect(page.getByText("출석 보상 · 누적 1일")).toHaveCount(0);
});

test("my page shows reading shortcuts and only available settings", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  let push = false;
  let isFavorite = true;
  let user = { id: "reader", email: "reader@example.invalid", display_name: "Reader", role: "user" };
  await page.route("**/api/features", (route) => route.fulfill({ json: { auth: true, push } }));
  await page.route("**/api/auth/me", (route) => route.fulfill({ json: { user } }));
  await page.route("**/api/auth/profile", (route) => {
    user = { ...user, display_name: route.request().postDataJSON().displayName };
    return route.fulfill({ json: { user } });
  });
  let passwordChanges = 0;
  await page.route("**/api/auth/password", (route) => {
    passwordChanges += 1;
    expect(route.request().postDataJSON()).toEqual({ currentPassword: "old-password", newPassword: "new-password1!" });
    return route.fulfill({ status: 204 });
  });
  await page.route("**/api/bookku/visit", (route) => route.fulfill({ status: 204 }));
  await page.route("**/api/bookku/favorites", (route) => {
    expect(route.request().postDataJSON()).toEqual({ book: "favorite", favorite: false });
    isFavorite = false;
    return route.fulfill({ status: 204 });
  });
  await page.route("**/api/bookku", (route) => route.fulfill({ json: {
    books: [{ id: "favorite", title: "별빛 도서관", favorite: isFavorite, current_page: 0, total_pages: 60 }],
    records: [], furniture: [], room: {}, coins: 0, earnedDays: 7,
    growth: { stage: 2, reflectionDays: 3 },
  } }));

  await page.goto("/settings");
  await expect(page.getByRole("heading", { name: "Reader의 작은 북카페" })).toBeVisible();
  await expect(page.getByText("북카페 성장", { exact: true })).toHaveCount(0);
  const editProfile = page.getByRole("button", { name: "프로필 수정", exact: true });
  await expect(editProfile).toHaveAttribute("aria-haspopup", "dialog");
  await expect(page.getByRole("link", { name: "독서 기록", exact: true })).toHaveAttribute("href", "/journal");
  await expect(page.getByRole("button", { name: "알림", exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /스크랩한 문장|앱 설정|자주 묻는 질문/ })).toHaveCount(0);
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.getByRole("button", { name: "고객센터에 메일 보내기" }).click();
  const support = page.getByRole("dialog", { name: "고객센터에 메일 보내기" });
  await expect(support.getByLabel("받는 사람")).toHaveValue("jishuya3015@gmail.com");
  await expect(support.getByRole("link", { name: "메일 앱 열기" })).toHaveAttribute("href", `mailto:jishuya3015@gmail.com?subject=${encodeURIComponent("북끄북끄 건의사항")}`);
  await support.getByRole("button", { name: "주소 복사" }).click();
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe("jishuya3015@gmail.com");
  await support.getByRole("button", { name: "닫기", exact: true }).click();

  await page.getByRole("button", { name: "좋아한 책" }).click();
  const favorites = page.getByRole("dialog", { name: "좋아한 책" });
  await expect(favorites.getByText("총 1권")).toBeVisible();
  await expect(favorites.getByRole("button", { name: "뒤로", exact: true })).toHaveCount(0);
  await favorites.getByRole("button", { name: "닫기", exact: true }).click();
  await expect(favorites).toHaveCount(0);
  await page.getByRole("button", { name: "좋아한 책" }).click();
  const favoriteSearch = favorites.getByRole("textbox", { name: "책 제목이나 저자 검색" });
  await favoriteSearch.fill("없는 책");
  await expect(favorites.getByRole("status")).toHaveText("검색 결과가 없어요.");
  await favorites.getByRole("button", { name: "검색어 지우기" }).click();
  const favorite = favorites.getByRole("link", { name: "별빛 도서관" });
  await expect(favorite.locator(".bk-cover")).toBeVisible();
  await favorite.click();
  await page.getByRole("dialog", { name: "책 이야기" }).getByRole("button", { name: "닫기", exact: true }).click();
  await expect(page).toHaveURL(/\/settings$/);
  await expect(page.getByRole("button", { name: "좋아한 책" })).toBeVisible();

  await page.getByRole("button", { name: "좋아한 책" }).click();
  await favorites.getByRole("button", { name: "별빛 도서관 좋아요 해제" }).click();
  await expect(favorite).toHaveCount(0);
  await expect(favorites.getByText("총 0권")).toBeVisible();
  await expect(page).toHaveURL(/\/settings$/);
  await favorites.getByRole("button", { name: "닫기", exact: true }).click();

  await editProfile.click();
  const account = page.getByRole("dialog", { name: "프로필 수정", exact: true });
  await expect(account).toBeVisible();
  await expect(page).toHaveURL(/\/settings$/);
  await expect(page.getByRole("button", { name: /회원 탈퇴/ })).toHaveCount(0);
  const email = account.getByLabel("이메일", { exact: true });
  const nickname = account.getByLabel("닉네임", { exact: true });
  const currentPassword = account.getByLabel("현재 비밀번호", { exact: true });
  const newPassword = account.getByLabel("새 비밀번호", { exact: true });
  const saveProfile = account.getByRole("button", { name: "변경하기", exact: true });
  await expect(email).toHaveValue(user.email);
  await expect(email).not.toBeEditable();
  await nickname.fill("책친구");
  await saveProfile.click();
  await expect(account).toHaveCount(0);
  await expect(editProfile).toBeFocused();
  await expect(page.getByRole("heading", { name: "책친구의 작은 북카페" })).toBeVisible();
  expect(passwordChanges).toBe(0);

  await editProfile.click();
  await nickname.fill("독서친구");
  await currentPassword.fill("old-password");
  await saveProfile.click();
  await expect(account.getByRole("alert")).toHaveText("현재 비밀번호와 새 비밀번호를 모두 입력해 주세요.");
  expect(user.display_name).toBe("책친구");
  expect(passwordChanges).toBe(0);
  for (const invalid of ["new-password", "newpassword1"]) {
    await newPassword.fill(invalid);
    await saveProfile.click();
    await expect(account.getByRole("alert")).toHaveText("숫자와 특수문자를 포함해 8자 이상 입력해 주세요.");
    expect(passwordChanges).toBe(0);
  }
  await newPassword.fill("new-password1!");
  await saveProfile.click();
  await expect(account).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "독서친구의 작은 북카페" })).toBeVisible();
  expect(passwordChanges).toBe(1);
  await page.goto("/account");
  await expect(account).toBeVisible();
  await account.getByRole("button", { name: "닫기", exact: true }).click();
  await expect(page).toHaveURL(/\/settings$/);
  await page.getByRole("button", { name: "테마 설정" }).click();
  const themeSheet = page.getByRole("dialog", { name: "화면 모드" });
  const screenMode = themeSheet.getByLabel("화면 모드", { exact: true });
  const initialTheme = await page.locator("html").getAttribute("data-theme");
  const initialMode = await screenMode.inputValue();
  await screenMode.selectOption("dark");
  await themeSheet.getByRole("button", { name: "취소" }).click();
  await expect(themeSheet).toBeHidden();
  expect(await page.locator("html").getAttribute("data-theme")).toBe(initialTheme);
  await page.getByRole("button", { name: "테마 설정" }).click();
  await expect(screenMode).toHaveValue(initialMode);
  await screenMode.selectOption("dark");
  await themeSheet.getByRole("button", { name: "저장" }).click();
  await expect(themeSheet).toBeHidden();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");

  push = true;
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(page.getByRole("region", { name: "설정", exact: true }).getByRole("button", { name: "알림", exact: true })).toBeVisible();
});

async function registerReaderAndBook(page: Page) {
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
  await expect(page).toHaveURL(/\/record\/[a-f0-9-]+$/);
}

test("range highlights match saved pages through edits, reload and completion", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await registerReaderAndBook(page);
  const url = page.url();
  const track = page.locator(".bk-review-progress-track");
  const add = page.getByRole("button", { name: "+ 구간 추가" });
  const save = page.getByRole("button", { name: "독서 기록 저장하기" });
  const finish = page.getByRole("button", { name: "완독", exact: true });
  const end = page.getByLabel("2번 끝 쪽");
  async function checkGraph(expected: [number, number][]) {
    const count = expected.reduce((sum, [first, last]) => sum + last - first + 1, 0);
    await expect(page.locator(".bk-review-meter strong")).toHaveText(Math.round(count / 80 * 100) + "%");
    await expect(track.locator("span")).toHaveCount(expected.length);
    await expect.poll(() => track.evaluate((bar) => {
      const bounds = bar.getBoundingClientRect();
      const origin = bounds.left + bar.clientLeft;
      const width = bounds.width - 2 * bar.clientLeft;
      return Array.from(bar.children, (element) => {
        const box = element.getBoundingClientRect();
        return {
          first: (box.left - origin) * 80 / width + 1,
          last: (box.right - origin) * 80 / width,
          color: getComputedStyle(element).backgroundColor,
        };
      });
    })).toEqual(expected.map(([first, last]) => ({
      first: expect.closeTo(first, 1), last: expect.closeTo(last, 1), color: "rgb(87, 116, 61)",
    })));
  }
  async function saveAndReopen() {
    const response = page.waitForResponse("**/api/bookku/records");
    await save.click();
    expect((await response).ok()).toBe(true);
    await page.getByRole("dialog", { name: "코인을 받았어요!" }).getByRole("button", { name: "확인" }).click();
    await page.waitForURL(/\/(books|journal)/);
    await page.goto(url);
  }
  await checkGraph([]);
  await page.getByRole("button", { name: "+10", exact: true }).click();
  await checkGraph([[1, 10]]);
  await add.click();
  await checkGraph([[1, 10]]);
  await page.getByLabel("2번 시작 쪽").fill("31");
  await checkGraph([[1, 10], [31, 31]]);
  await page.getByRole("button", { name: "+10", exact: true }).click();
  await checkGraph([[1, 10], [31, 40]]);
  await add.click();
  await page.getByLabel("3번 시작 쪽").fill("9");
  await page.getByLabel("3번 끝 쪽").fill("30");
  await checkGraph([[1, 40]]);
  await page.getByRole("button", { name: "3번 범위 삭제" }).click();
  await checkGraph([[1, 10], [31, 40]]);
  await end.fill("81");
  await expect(end).toHaveValue("80");
  await checkGraph([[1, 10], [31, 80]]);
  await expect(page.locator(".bk-review-reading-state")).toHaveText("읽는 중");
  await end.fill("40");
  await saveAndReopen();
  await checkGraph([[1, 10], [31, 40]]);
  await expect(page.getByLabel("1번 시작 쪽")).toHaveValue("41");
  await page.goto("/journal");
  await page.locator(".bk-journal-record-title").click();
  await expect(end).toHaveValue("40");
  await end.fill("45");
  await checkGraph([[1, 10], [31, 45]]);
  await saveAndReopen();
  await checkGraph([[1, 10], [31, 45]]);
  await finish.click();
  await checkGraph([[1, 80]]);
  await expect(page.locator(".bk-review-added")).toHaveText("+55쪽 읽음");
  await page.getByRole("button", { name: "완독", exact: true, pressed: true }).click();
  await checkGraph([[1, 10], [31, 45]]);
  await finish.click();
  await saveAndReopen();
  await checkGraph([[1, 80]]);
  await expect(finish).toBeDisabled();
  await expect(page.locator(".bk-review-reading-state")).toHaveText("완독");
  await page.goto("/journal");
  await expect(page.getByText("총 80쪽 읽음", { exact: true })).toBeVisible();
});

test("first book and illustrated reading journal on a mobile viewport", async ({ page }) => {
  await registerReaderAndBook(page);

  const recordCover = page.locator(".bk-review-book-summary .bk-sample-cover .bk-cover-muted");
  await expect(recordCover).toBeVisible();
  await expect.poll(() => recordCover.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);
  await page.getByLabel("1번 시작 쪽").fill("1");
  await page.getByLabel("1번 끝 쪽").fill("15");
  await page.getByRole("button", { name: "생각노트" }).click();
  await page.getByLabel("책을 읽고 어떤 느낌이 들었나요?").fill("별이 예뻤어요.");
  await expect(page.getByText("글귀 남기기", { exact: false })).toHaveCount(0);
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
  await expect(page.getByText("사진 첨부됨")).toHaveCount(0);
  const entry = page.locator(".bk-review-entry");
  const track = entry.locator(".bk-review-attachments");
  await entry.getByRole("button", { name: "사진 보기" }).click();
  await expect(entry.getByAltText("첨부 사진")).toBeInViewport();
  await expect(entry.getByAltText("첨부 그림")).not.toBeInViewport({ ratio: .01 });
  const photoBounds = await entry.getByAltText("첨부 사진").boundingBox();
  const noteBounds = await entry.getByRole("textbox").boundingBox();
  if (!photoBounds || !noteBounds) throw new Error("Thought note layout is missing");
  expect(photoBounds.y + photoBounds.height).toBeLessThan(noteBounds.y);
  expect(photoBounds.width).toBeCloseTo(await track.evaluate((element) => element.clientWidth), 0);
  await track.evaluate((element) => element.scrollTo({ left: element.clientWidth }));
  await expect(entry.getByRole("button", { name: "그림 보기" })).toHaveAttribute("aria-pressed", "true");
  await expect(entry.getByAltText("첨부 그림")).toBeInViewport();
  await expect(entry.getByAltText("첨부 사진")).not.toBeInViewport({ ratio: .01 });
  await entry.getByRole("button", { name: "사진 보기" }).click();
  await page.getByRole("button", { name: "사진 지우기" }).click();
  await expect(page.getByAltText("첨부 사진")).toHaveCount(0);
  await expect(page.getByAltText("첨부 그림")).toBeVisible();
  await page.getByLabel("독서 사진").setInputFiles([
    "frontend/public/icons/icon-192.png", "frontend/public/icons/icon-512.png",
  ]);
  await expect(entry.getByAltText("첨부 사진 1")).toBeVisible();
  await track.evaluate((element) => element.scrollTo({ left: element.clientWidth }));
  await expect(entry.getByRole("button", { name: "사진 2 보기" })).toHaveAttribute("aria-pressed", "true");
  await expect(entry.getByAltText("첨부 사진 2")).toBeInViewport();
  await entry.getByRole("button", { name: "그림 보기" }).click();
  await expect(entry.getByAltText("첨부 그림")).toBeInViewport();
  await page.getByRole("button", { name: "무서워요" }).click();
  await page.getByRole("button", { name: "독서 기록 저장하기" }).click();
  const reward = page.getByRole("dialog", { name: "코인을 받았어요!" });
  await expect(reward.getByText("+25코인", { exact: true })).toBeVisible();
  await expect(reward.getByText("오늘 첫 독서", { exact: true })).toBeVisible();
  await expect(reward.getByText("오늘 첫 감상", { exact: true })).toBeVisible();
  await expect(reward.getByText("25코인", { exact: true })).toBeVisible();
  await reward.getByRole("button", { name: "확인" }).click();
  await expect(reward).toHaveCount(0);
  await expect(page.getByText("별이 예뻤어요.")).toBeVisible();
  await expect(page.locator(".bk-reading-card header")).toContainText("15쪽");
  await page.getByRole("button", { name: "좋아요", exact: true }).click();
  await expect(page.getByRole("button", { name: "좋아요", exact: true })).toHaveAttribute("aria-pressed", "true");
  await page.reload();
  await expect(page.getByText("별이 예뻤어요.")).toBeVisible();
  const story = page.getByRole("dialog", { name: "책 이야기" });
  const storyMedia = story.locator(".bk-story-attachments");
  await storyMedia.scrollIntoViewIfNeeded();
  await expect(storyMedia.getByAltText("그림")).toBeInViewport();
  await expect(storyMedia.getByAltText("사진 2")).not.toBeInViewport({ ratio: .01 });
  await expect(storyMedia.getByAltText("사진 1")).toHaveCount(1);
  await storyMedia.evaluate((element) => element.scrollTo({ left: 2 * element.clientWidth }));
  await expect(story.getByRole("button", { name: "사진 2 보기" })).toHaveAttribute("aria-pressed", "true");
  await expect(storyMedia.getByAltText("그림")).not.toBeInViewport({ ratio: .01 });
  await storyMedia.getByRole("button", { name: "사진 2 확대" }).click();
  const photoZoom = page.getByRole("dialog", { name: "사진 2", exact: true });
  await expect(photoZoom.getByAltText("사진 2")).toBeVisible();
  await photoZoom.getByRole("button", { name: "닫기" }).click();
  await story.getByRole("button", { name: "닫기", exact: true }).click();
  await page.getByRole("link", { name: "내 기록", exact: true }).click();
  await expect(page.getByText("이번 달 출석", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "사진 2 확대" }).click();
  await expect(page.getByRole("dialog", { name: "사진 2" })).toBeVisible();
  await expect(page.getByRole("dialog").getByAltText("사진 2")).toBeVisible();
  await page.getByRole("button", { name: "닫기" }).click();
  await page.locator(".bk-journal-record-title").click();
  await page.getByLabel("1번 끝 쪽").fill("18");
  await page.getByRole("button", { name: "독서 기록 저장하기" }).click();
  await expect(reward.getByText("+3코인", { exact: true })).toBeVisible();
  await reward.getByRole("button", { name: "확인" }).click();
  await expect(page.getByText("1~18쪽 읽었어요", { exact: true })).toBeVisible();
  await expect(page.getByRole("region", { name: /독서기록$/ }).getByText("총 18쪽 읽음")).toBeVisible();
  await page.getByRole("button", { name: "이전 달" }).click();
  await expect(page.getByText("이날 남긴 독서 기록이 없어요.")).toBeVisible();
  await page.getByRole("button", { name: "다음 달" }).click();
  await expect(page.getByRole("region", { name: /독서기록$/ }).getByText("총 18쪽 읽음")).toBeVisible();
  await expect(page.getByRole("group", { name: "독서 기록 보기" })).toHaveCount(0);
  await expect(page.locator(".bk-journal-record-title")).toBeVisible();

  await page.goto("/settings");
  await page.getByRole("button", { name: "좋아한 책" }).click();
  await expect(page.getByRole("dialog").getByRole("link", { name: "별빛 도서관" })).toBeVisible();
  await page.getByRole("dialog").getByRole("button", { name: "닫기", exact: true }).click();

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
