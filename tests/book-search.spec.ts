import { expect, test } from "@playwright/test";

test("registers library editions with an optional manually entered page count", async ({ page }) => {
  const coverUrl = "https://covers.example.invalid/little-prince.png";
  const books: { id: string; manually_completed_on?: string | null; [key: string]: unknown }[] = [];
  await page.route("**/api/features", (route) => route.fulfill({ json: { auth: true } }));
  await page.route("**/api/auth/me", (route) => route.fulfill({
    json: { user: { id: "reader", email: "reader@example.com", display_name: "Reader", role: "user" } },
  }));
  await page.route("**/api/bookku/visit", (route) => route.fulfill({ json: {} }));
  await page.route("**/api/bookku", (route) => route.fulfill({
    json: { books, records: [], furniture: [], room: {}, coins: 0, earnedDays: 0 },
  }));
  await page.route("**/api/bookku/books/search?*", (route) => {
    expect(new URL(route.request().url()).searchParams.get("q")).toBe("어린 왕자");
    return route.fulfill({ json: {
      books: [
        { title: "어린 왕자 초판", author: "생텍쥐페리", publisher: "쪽수 미제공 출판사", pages: null, coverUrl: null },
        { title: "어린 왕자", author: "생텍쥐페리", publisher: "예시 출판사", publicationYear: "2024", pages: null, isbn: "9781234567897", coverUrl },
      ],
      hasMore: false,
    } });
  });
  await page.route("**/api/bookku/books/details?*", (route) => {
    const params = new URL(route.request().url()).searchParams;
    expect(params.get("isbn")).toBe("9781234567897");
    return route.fulfill({ json: {
      publicationDate: "2024-05-17", description: "&lt;별&gt;에서 온 어린 왕자의 이야기입니다.",
      pages: params.get("pages") === "no" ? null : 20,
      yes24: params.get("pages") === "no" ? null : { coverUrl: null, productUrl: "https://www.yes24.com/product/goods/123" },
    } });
  });
  const coverImage = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aGZsAAAAASUVORK5CYII=", "base64");
  await page.route(coverUrl, (route) => route.fulfill({ contentType: "image/png", body: coverImage }));
  await page.route("**/api/bookku/books", (route) => {
    const book = route.request().postDataJSON();
    expect(book).toMatchObject(books.length === 0
      ? { title: "어린 왕자 초판", author: "생텍쥐페리", publisher: "수정한 출판사", pages: null, coverUrl: null,
        cover: expect.stringMatching(/^data:image\/jpeg;base64,/) }
      : { title: "어린 왕자", author: "생텍쥐페리", pages: 128, isbn: "9781234567897", coverUrl });
    books.push({ id: book.id, title: book.title, author: book.author, publisher: book.publisher,
      total_pages: book.pages, current_page: 0, cover_id: null, cover_url: book.coverUrl, isbn: book.isbn });
    return route.fulfill({ json: {} });
  });

  await page.route("**/api/bookku/books/completion", (route) => {
    const { book, completed } = route.request().postDataJSON();
    expect(book).toBe(books[0].id);
    expect(typeof completed).toBe("boolean");
    books[0].manually_completed_on = completed ? "2026-12-08" : null;
    return route.fulfill({ status: 204 });
  });

  await page.goto("/books");
  await page.getByRole("button", { name: "1번 빈 칸에 책 추가", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "새 책 등록하기" });
  await expect(dialog.getByRole("textbox", { name: "출판사" })).toBeHidden();
  await expect(dialog.getByText("책 표지", { exact: true })).toBeHidden();
  await expect(dialog.getByRole("button", { name: "표지 추가" })).toBeHidden();
  await dialog.getByRole("textbox", { name: "도서 검색" }).fill("어린 왕자");
  await dialog.getByRole("button", { name: "검색", exact: true }).click();
  await dialog.getByRole("button", { name: /어린 왕자.*쪽수 미제공 출판사/ }).click();
  await expect(dialog.getByText("선택했어요.", { exact: false })).toHaveCount(0);
  await expect(dialog.getByLabel("책 제목")).toHaveValue("어린 왕자 초판");
  await expect(dialog.getByLabel("전체 쪽수")).toHaveValue("");
  await expect(dialog.getByLabel("전체 쪽수")).toBeFocused();
  await expect(dialog.locator(".bk-book-search-results")).toHaveCount(0);
  const publisher = dialog.getByRole("textbox", { name: "출판사" });
  await expect(publisher).toHaveValue("쪽수 미제공 출판사");
  await publisher.fill("수정한 출판사");
  await dialog.locator('input[type="file"]').setInputFiles({ name: "cover.png", mimeType: "image/png", buffer: coverImage });
  await expect(dialog.getByAltText("책 표지 미리보기")).toBeVisible();

  await dialog.getByRole("button", { name: "책 등록하기" }).click();
  await expect(dialog).toBeHidden();
  const firstEdition = page.getByRole("link", { name: "어린 왕자 초판", exact: true });
  await firstEdition.click();
  const story = page.getByRole("dialog", { name: "책 이야기" });
  await expect(story.getByText("0쪽 읽음", { exact: true })).toBeVisible();
  await expect(story.getByRole("link", { name: "기록하기", exact: true })).toBeVisible();
  await expect(story.getByRole("slider", { name: "독서 진행률" })).toHaveCount(0);
  await story.getByRole("button", { name: "닫기", exact: true }).click();

  await expect(story).toBeHidden();
  await page.getByRole("button", { name: "1번 빈 칸에 책 추가", exact: true }).click();
  await dialog.getByRole("textbox", { name: "도서 검색" }).fill("어린 왕자");
  await dialog.getByRole("button", { name: "검색", exact: true }).click();
  await dialog.getByRole("button", { name: /어린 왕자.*예시 출판사.*2024년/ }).click();
  await expect(dialog.getByText("선택했어요.", { exact: false })).toHaveCount(0);
  await expect(dialog.getByLabel("전체 쪽수")).toHaveValue("20");
  await expect(dialog.getByText(/쪽수 입력 참고|전체 쪽수 ·|국립중앙도서관|도서 정보 제공/)).toHaveCount(0);
  await expect(dialog.getByText("예스24", { exact: true })).toHaveCount(0);
  await dialog.getByLabel("전체 쪽수").fill("128");
  await expect(dialog.getByText("2024-05-17")).toBeVisible();
  const publication = dialog.locator(".bk-registration-publication");
  await expect(dialog.getByRole("textbox", { name: "출판사" })).toHaveValue("예시 출판사");
  await expect(publication.getByText("출판일", { exact: true })).toBeVisible();
  const preview = dialog.locator(".bk-registration-preview");
  await expect(preview).toHaveAttribute("data-with-cover", "true");
  await expect(preview.getByText("책 소개", { exact: true })).toHaveCount(0);
  const intro = preview.getByText("<별>에서 온 어린 왕자의 이야기입니다.");
  await expect(intro).toBeVisible();
  await expect(preview.getByText("출처 · 도서관 정보나루")).toHaveCSS("text-align", "right");
  await expect(preview.getByRole("button", { name: "표지 변경" })).toHaveCount(0);
  const coverBox = await preview.getByAltText("책 표지 미리보기").boundingBox();
  const titleBox = await preview.getByText("책 표지", { exact: true }).boundingBox();
  const textStart = await intro.evaluate((paragraph) => {
    const range = document.createRange();
    range.selectNodeContents(paragraph);
    const firstLine = range.getClientRects()[0];
    return { x: firstLine.left, y: firstLine.top };
  });
  expect(coverBox!.y).toBeGreaterThanOrEqual(titleBox!.y + titleBox!.height);
  expect(textStart.y).toBeGreaterThanOrEqual(titleBox!.y + titleBox!.height);
  expect(Math.abs(textStart.y - coverBox!.y)).toBeLessThan(10);
  expect(textStart.x).toBeGreaterThanOrEqual(coverBox!.x + coverBox!.width);
  await expect(preview.getByAltText("책 표지 미리보기")).toHaveAttribute("src", coverUrl);
  await dialog.getByRole("button", { name: "책 등록하기" }).click();
  await expect(dialog).toBeHidden();
  const cover = page.getByRole("link", { name: "어린 왕자", exact: true }).locator("img.bk-cover-muted");
  await expect(cover).toHaveAttribute("src", coverUrl);
  await page.reload();
  await expect(cover).toHaveAttribute("src", coverUrl);
  await expect(cover).toHaveJSProperty("naturalWidth", 1);
  await page.getByRole("link", { name: "어린 왕자", exact: true }).click();
  const progress = story.locator(".bk-story-progress");
  await expect(progress.getByText("예시 출판사", { exact: true })).toBeVisible();
  await expect(story.locator(".bk-summary-details > p")).toHaveText("2024년 생텍쥐페리");
  await expect(story.locator(".bk-story-publication-year")).toHaveCSS("color", "rgb(117, 106, 96)");
  for (const label of ["출판사", "책 소개"]) {
    await expect(story.locator(".bk-story-date-label").getByText(label, { exact: true })).toBeVisible();
  }
  await expect(story.getByText(/전체 쪽수 참고/)).toHaveCount(0);
  const introduction = story.getByText("<별>에서 온 어린 왕자의 이야기입니다.");
  await expect(introduction).toBeVisible();
  await expect(progress).toContainText("어린 왕자의 이야기입니다.");
  const credit = story.getByText("출처 · 도서관 정보나루");
  await expect(introduction).toHaveCSS("-webkit-line-clamp", "2");
  await expect(credit).toHaveCount(0);
  await introduction.click();
  await expect(introduction).toHaveCSS("-webkit-line-clamp", "none");
  await expect(credit).toHaveCount(0);
  await introduction.click();
  await expect(introduction).toHaveCSS("-webkit-line-clamp", "2");

  await page.goto("/books");
  await firstEdition.click();
  await story.getByRole("link", { name: "기록하기" }).click();
  await page.getByRole("button", { name: "쪽수 없이 완독", exact: true }).click();
  await expect(page.getByRole("button", { name: "완독 취소" })).toBeVisible();
  await page.goBack();
  await expect(story).toBeVisible();
  await expect(story.locator(".bk-story-milestone")).toHaveText("★ 완독 1권째");

  await page.goto("/");
  const room = page.getByRole("region", { name: "북카페 책장" });
  await room.getByRole("button", { name: "오른쪽 책장" }).click();
  const spine = room.getByRole("group", { name: "완독 책장 1단" }).getByRole("button", { name: "어린 왕자 초판" });
  await expect(spine).toBeVisible();
  await expect(spine).toHaveAttribute("style", /width: 11\.1/);
  await spine.click();
  await room.getByRole("link", { name: "책 상세 열기" }).click();
  await story.getByRole("link", { name: "기록하기" }).click();
  await page.getByRole("button", { name: "완독 취소" }).click();
  await expect(page.getByRole("button", { name: "쪽수 없이 완독", exact: true })).toBeVisible();
  await page.goBack();
  await expect(story).toBeVisible();
  await expect(story.locator(".bk-story-milestone")).toHaveCount(0);
  await story.getByRole("button", { name: "닫기", exact: true }).click();
  await expect(spine).toHaveCount(0);
});

test("keeps the introduction on the story page and shows only internal gaps in the editor", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.route("**/api/features", (route) => route.fulfill({ json: { auth: true } }));
  await page.route("**/api/auth/me", (route) => route.fulfill({
    json: { user: { id: "reader", display_name: "Reader", role: "user" } },
  }));
  await page.route("**/api/bookku/visit", (route) => route.fulfill({ status: 204 }));
  await page.route("**/api/bookku", (route) => route.fulfill({ json: {
    books: [{ id: "story", title: "귀동이", author: "포송령 원작", isbn: "9781234567897", total_pages: 44, current_page: 0, featured_slot: null }],
    records: [], room: {}, furniture: [], coins: 0,
  } }));
  await page.route("**/api/bookku/books/details?*", (route) => {
    return route.fulfill({ json: { description: "오래된 책 속에서 작은 숲을 발견한 아이가 숲을 탐험하는 이야기입니다. ".repeat(5) } });
  });
  const intro = page.locator(".bk-story-introduction-text");
  const summary = page.locator(".bk-book-summary");
  await page.goto("/record/story");
  await expect(summary.getByText("포송령 원작")).toBeVisible();
  await expect(intro).toHaveCount(0);
  const gaps = page.getByRole("group", { name: "아직 읽지 않은 구간" });
  await expect(gaps).toHaveCount(0);
  await page.getByLabel("1번 끝 쪽", { exact: true }).fill("10");
  await expect(gaps).toHaveCount(0);
  await page.getByRole("button", { name: "+ 구간 추가" }).click();
  await page.getByLabel("2번 시작 쪽", { exact: true }).fill("20");
  await page.getByLabel("2번 끝 쪽", { exact: true }).fill("40");
  await expect(gaps.getByRole("button")).toHaveText(["11~19쪽"]);
  await page.getByLabel("1번 시작 쪽", { exact: true }).fill("5");
  await expect(gaps.getByRole("button")).toHaveText(["11~19쪽"]);
  await gaps.getByRole("button", { name: "11~19쪽" }).click();
  await expect(gaps).toHaveCount(0);
  await page.goto("/books/story");
  await expect(intro).toBeVisible();
  const cover = (await summary.locator(".bk-cover").boundingBox())!;
  const author = (await summary.getByText("포송령 원작").boundingBox())!;
  const badge = (await summary.getByText("시작 전").boundingBox())!;
  const bounds = (await summary.boundingBox())!;
  const percent = (await summary.locator(".bk-story-status").boundingBox())!;
  expect(cover.x + cover.width / 2).toBeCloseTo(bounds.x + bounds.width / 2, 0);
  expect(percent.y).toBeLessThan(cover.y);
  expect(badge.x).toBeLessThan(cover.x);
  expect(author.y).toBeGreaterThan(cover.y + cover.height);
  await expect(page.locator(".bk-story-progress .bk-book-introduction")).toBeVisible();
  const folded = await intro.evaluate((el) => el.clientHeight);
  await expect(intro).toHaveCSS("-webkit-line-clamp", "2");
  await intro.click();
  expect(await intro.evaluate((el) => el.clientHeight)).toBeGreaterThan(folded);
  await intro.click();
  expect(await intro.evaluate((el) => el.clientHeight)).toBe(folded);
});

test("groups duplicate editions and prefers a paperback with verified pages", async ({ page }) => {
  const original = {
    title: "아몬드 :손원평 장편소설", author: "지은이: 손원평", publisher: "창비",
    isbn: "9788936434267", coverUrl: "https://covers.example.invalid/changbi.jpg",
  };
  const reprint = {
    ...original, publisher: "다즐링", publicationYear: "2023", isbn: "9791198363510", coverUrl: "https://covers.example.invalid/dazzling.jpg",
  };
  const largePrint = { ...original, title: "아몬드 :큰글자도서", isbn: "9788936475642" };
  const related = { ...original, title: "아몬드 초콜릿 왈츠", isbn: "9788949123172" };
  const sameTitleDifferentAuthor = { ...original, title: "아몬드", author: "다른 저자", isbn: "9781234567897" };
  const detailsRequested: string[] = [];
  await page.route("**/api/features", (route) => route.fulfill({ json: { auth: true } }));
  await page.route("**/api/auth/me", (route) => route.fulfill({
    json: { user: { id: "reader", email: "reader@example.com", display_name: "Reader", role: "user" } },
  }));
  await page.route("**/api/bookku/visit", (route) => route.fulfill({ status: 204 }));
  await page.route("**/api/bookku", (route) => route.fulfill({
    json: { books: [], records: [], furniture: [], room: {}, coins: 0, earnedDays: 0 },
  }));
  await page.route("**/api/bookku/books/search?*", (route) => {
    const params = new URL(route.request().url()).searchParams;
    const books = params.get("q") === reprint.isbn
      ? [reprint]
      : [related, original, original, largePrint, reprint, sameTitleDifferentAuthor];
    return route.fulfill({ json: { books, hasMore: false } });
  });
  await page.route("**/api/bookku/books/details?*", (route) => {
    const isbn = new URL(route.request().url()).searchParams.get("isbn")!;
    detailsRequested.push(isbn);
    return route.fulfill({ json: {
      publicationDate: null, description: null,
      pages: isbn === reprint.isbn ? 314 : null, yes24: null,
    } });
  });

  await page.goto("/books");
  await page.getByRole("button", { name: "1번 빈 칸에 책 추가", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "새 책 등록하기" });
  const search = dialog.getByRole("textbox", { name: "도서 검색" });
  await search.fill("아몬드");
  await dialog.getByRole("button", { name: "검색", exact: true }).click();
  const groups = dialog.locator(".bk-book-search-results").first().locator(":scope > li");
  await expect(groups).toHaveCount(3);
  await expect(groups.first().getByRole("button", { name: /아몬드.*다즐링.*314쪽/ })).toBeVisible();
  expect(detailsRequested.sort()).toEqual([original.isbn, reprint.isbn].sort());
  await expect(groups.first().locator("summary")).toHaveText(/판본 보기.*3종/);
  await expect(groups.first().getByRole("button", { name: /9788936434267/ })).toHaveCount(0);
  await groups.first().getByText("판본 보기", { exact: true }).click();
  await expect(groups.first().getByText("판본 접기", { exact: true })).toBeVisible();
  await expect(groups.first().getByRole("button", { name: /9788936434267/ })).toHaveCount(1);
  await expect(groups.first().getByRole("button", { name: /큰글자책.*9788936475642/ })).toBeVisible();

  await search.fill(reprint.isbn);
  await dialog.getByRole("button", { name: "검색", exact: true }).click();
  await expect(groups).toHaveCount(1);
  await expect(groups.first().getByRole("button", { name: /9791198363510/ })).toBeVisible();
  await expect(dialog.getByText("판본 보기", { exact: true })).toHaveCount(0);
  expect(detailsRequested).toHaveLength(2);
  await groups.first().getByRole("button", { name: /9791198363510/ }).click();
  const publication = dialog.locator(".bk-registration-publication");
  await expect(dialog.getByRole("textbox", { name: "출판사" })).toHaveValue("다즐링");
  await expect(publication.getByText("출판연도", { exact: true })).toBeVisible();
  await expect(publication.getByText("2023년", { exact: true })).toBeVisible();
});

test("creates a range and note from book story and deletes only that record", async ({ page }) => {
  const book = { id: "my-book", title: "아몬드", author: "손원평", total_pages: null as number | null,
    current_page: 0, featured_slot: null, cover_id: null };
  const records: object[] = [];
  await page.route("**/api/features", (route) => route.fulfill({ json: { auth: true } }));
  await page.route("**/api/auth/me", (route) => route.fulfill({
    json: { user: { id: "reader", email: "reader@example.com", display_name: "Reader", role: "user" } },
  }));
  await page.route("**/api/bookku", (route) => route.fulfill({ json: { books: [book], records, furniture: [], room: {}, coins: 0 } }));
  await page.route("**/api/bookku/records", (route) => {
    const payload = route.request().postDataJSON();
    expect(payload.lastPage).toBeUndefined();
    expect(payload.pageRanges).toEqual([[1, 20]]);
    expect(payload.text).toBe("첫 감상");
    book.current_page = 20;
    records.unshift({ id: payload.id, book_id: book.id, last_page: null, page_ranges: payload.pageRanges,
      day: "2026-12-08", text: payload.text });
    return route.fulfill({ json: { rewards: [] } });
  });
  await page.route("**/api/bookku/books/total-pages", (route) => {
    book.total_pages = route.request().postDataJSON().pages;
    return route.fulfill({ status: 204 });
  });

  await page.goto("/books/my-book");
  const story = page.getByRole("dialog", { name: "책 이야기" });
  await story.getByRole("link", { name: "기록하기" }).click();
  await expect(page).toHaveURL(/\/record\/my-book$/);
  await page.getByLabel("1번 끝 쪽", { exact: true }).fill("20");
  await page.getByRole("button", { name: "생각노트" }).click();
  await page.getByRole("textbox", { name: "책을 읽고 어떤 느낌이 들었나요?" }).fill("첫 감상");
  await page.getByRole("button", { name: "독서 기록 저장하기" }).click();
  await expect(story.getByText("1~20쪽")).toBeVisible();
  await expect(story.getByText("첫 감상")).toBeVisible();
  await expect(story.getByText("20쪽 읽음", { exact: true })).toBeVisible();
  await story.getByRole("link", { name: "기록하기" }).click();
  await page.getByText("전체 쪽수 입력", { exact: true }).click();
  await page.getByRole("textbox", { name: "전체 쪽수" }).fill("200");
  await page.getByRole("button", { name: "쪽수 저장" }).click();
  await expect(page.locator(".bk-review-page-value")).toHaveText("20 / 200쪽");
  await page.getByRole("button", { name: "전체 쪽수 200쪽 수정" }).click();
  const storyTotalPagesInput = page.getByRole("textbox", { name: "전체 쪽수" });
  await storyTotalPagesInput.fill("220");
  await storyTotalPagesInput.press("Enter");
  await expect(page.getByRole("button", { name: "전체 쪽수 220쪽 수정" })).toBeVisible();
  await expect(page.getByText("책을 읽고 어떤 생각이 들었나요?", { exact: true })).toHaveCount(0);
  await expect(page.getByText("전체 쪽수 수정", { exact: true })).toBeHidden();
  await page.getByRole("button", { name: "전체 쪽수 220쪽 수정" }).click();
  const totalPages = page.getByRole("textbox", { name: "전체 쪽수" });
  await expect(totalPages).toHaveValue("220");
  await totalPages.fill("240");
  await expect(page.locator(".bk-story-total-pages-inline").getByRole("button", { name: "저장" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "전체 쪽수 240쪽 수정" })).toBeVisible();
  await expect(page.getByRole("button", { name: "생각노트" })).toHaveAttribute("aria-expanded", "false");
  await page.goBack();
  await expect(story.locator(".bk-review-page-value")).toHaveText("20 / 240쪽");
  await page.route("**/api/bookku/records/remove", (route) => {
    expect(route.request().postDataJSON()).toMatchObject({ book: book.id, id: expect.any(String) });
    records.length = 0;
    book.current_page = 0;
    return route.fulfill({ status: 204 });
  });
  await story.getByRole("button", { name: "감상 메뉴" }).click();
  await story.getByRole("button", { name: "기록 삭제" }).click();
  await page.getByRole("dialog", { name: "이 독서 기록을 삭제할까요?" }).getByRole("button", { name: "삭제", exact: true }).click();
  await expect(story.getByText("아직 작성된 독서감상이 없어요")).toBeVisible();
  await expect(story.locator(".bk-review-page-value")).toHaveText("0 / 240쪽");
});

test("records pages with optional mood and note for a book without a total", async ({ page }) => {
  const book = { id: "my-book", title: "아몬드", total_pages: null, current_page: 0 };
  await page.route("**/api/features", (route) => route.fulfill({ json: { auth: true } }));
  await page.route("**/api/auth/me", (route) => route.fulfill({
    json: { user: { id: "reader", email: "reader@example.com", display_name: "Reader", role: "user" } },
  }));
  await page.route("**/api/bookku", (route) => route.fulfill({
    json: { books: [book], records: [], furniture: [], room: {}, coins: 0 },
  }));
  await page.route("**/api/bookku/records", (route) => {
    book.current_page = route.request().postDataJSON().pageRanges[0][1];
    return route.fulfill({ json: { rewards: [] } });
  });

  for (const entry of [
    { lastPage: 10, mood: "", text: "" },
    { lastPage: 40, mood: "신나요", text: "" },
    { lastPage: 60, mood: "", text: "주인공의 용기가 기억에 남아요." },
  ]) {
    await page.goto("/record/my-book");
    await page.getByLabel("1번 시작 쪽").fill("1");
    await page.getByLabel("1번 끝 쪽").fill(String(entry.lastPage));
    const addNote = page.getByRole("button", { name: "생각노트" });
    await expect(page.getByRole("group", { name: "감정 선택" })).toBeHidden();
    await expect(addNote).toHaveAttribute("aria-expanded", "false");
    if (entry.mood) {
      await addNote.click();
      await page.getByRole("group", { name: "감정 선택" }).getByRole("button", { name: entry.mood }).click();
      await addNote.click();
      await expect(addNote).toHaveAttribute("aria-expanded", "false");
    }
    if (entry.text) {
      await addNote.click();
      await page.getByRole("textbox", { name: "책을 읽고 어떤 느낌이 들었나요?" }).fill(entry.text);
      await addNote.click();
      await expect(addNote).toHaveAttribute("aria-expanded", "false");
    }

    const saved = page.waitForResponse("**/api/bookku/records");
    await page.getByRole("button", { name: "독서 기록 저장하기" }).click();
    const response = await saved;
    expect(response.ok()).toBe(true);
    expect(response.request().postDataJSON()).toMatchObject({ pageRanges: [[1, entry.lastPage]], mood: entry.mood, text: entry.text });
    expect(response.request().postDataJSON()).not.toHaveProperty("reflectionPage");
    await expect(page).toHaveURL(/\/books\/my-book$/);
  }
});
