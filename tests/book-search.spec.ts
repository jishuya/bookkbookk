import { expect, test } from "@playwright/test";

test("registers library editions with and without a total page count", async ({ page }) => {
  const coverUrl = "https://covers.example.invalid/little-prince.png";
  const books: object[] = [];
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
        { title: "어린 왕자", author: "생텍쥐페리", publisher: "예시 출판사", edition: "개정판", pages: 128, isbn: "9781234567897", coverUrl },
      ],
      hasMore: false,
    } });
  });
  await page.route(coverUrl, (route) => route.fulfill({
    contentType: "image/png",
    body: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aGZsAAAAASUVORK5CYII=", "base64"),
  }));
  await page.route("**/api/bookku/books", (route) => {
    const book = route.request().postDataJSON();
    expect(book).toMatchObject(books.length === 0
      ? { title: "어린 왕자 초판", author: "생텍쥐페리", pages: null, coverUrl: null }
      : { title: "어린 왕자", author: "생텍쥐페리", pages: 128, isbn: "9781234567897", coverUrl });
    books.push({ id: book.id, title: book.title, author: book.author, total_pages: book.pages, current_page: 0, cover_id: null, cover_url: book.coverUrl });
    return route.fulfill({ json: {} });
  });

  await page.goto("/books");
  await page.getByRole("button", { name: "1번 빈 칸에 책 추가", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "새 책 등록하기" });
  await dialog.getByRole("textbox", { name: "도서 검색" }).fill("어린 왕자");
  await dialog.getByRole("button", { name: "책 검색", exact: true }).click();
  await dialog.getByRole("button", { name: /어린 왕자.*쪽수 미제공 출판사/ }).click();
  await expect(dialog.getByRole("status")).toContainText("전체 쪽수는 비워둬도 돼요.");
  await expect(dialog.getByLabel("책 제목")).toHaveValue("어린 왕자 초판");
  await expect(dialog.getByLabel("전체 쪽수")).toHaveValue("");
  await expect(dialog.getByLabel("전체 쪽수")).toBeFocused();
  await expect(dialog.locator(".bk-book-search-results")).toHaveCount(0);

  await dialog.getByRole("button", { name: "책 등록하기" }).click();
  await expect(dialog).toBeHidden();
  const firstEdition = page.getByRole("link", { name: "어린 왕자 초판", exact: true });
  await expect(firstEdition).toContainText("0쪽 읽음");
  await firstEdition.click();
  const story = page.getByRole("dialog", { name: "책 이야기" });
  await expect(story.getByRole("textbox", { name: /마지막으로 읽은 쪽/ })).toBeEnabled();
  await expect(story.getByRole("slider", { name: "독서 진행률" })).toHaveCount(0);
  await story.getByRole("button", { name: "닫기", exact: true }).click();

  await expect(story).toBeHidden();
  await page.getByRole("button", { name: "1번 빈 칸에 책 추가", exact: true }).click();
  await dialog.getByRole("textbox", { name: "도서 검색" }).fill("어린 왕자");
  await dialog.getByRole("button", { name: "책 검색", exact: true }).click();
  await dialog.getByRole("button", { name: /어린 왕자.*예시 출판사/ }).click();
  await expect(dialog.getByRole("status")).toContainText("선택했어요.");
  await expect(dialog.getByLabel("전체 쪽수")).toHaveValue("128");
  await expect(dialog.getByAltText("책 표지 미리보기")).toHaveAttribute("src", coverUrl);
  await dialog.getByRole("button", { name: "책 등록하기" }).click();
  await expect(dialog).toBeHidden();
  const cover = page.getByRole("link", { name: "어린 왕자", exact: true }).locator("img.bk-cover-muted");
  await expect(cover).toHaveAttribute("src", coverUrl);
  await page.reload();
  await expect(cover).toHaveAttribute("src", coverUrl);
  await expect(cover).toHaveJSProperty("naturalWidth", 1);
});
