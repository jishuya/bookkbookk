import { randomUUID } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { devices, expect, test } from "@playwright/test";

test.use({ ...devices["iPhone 13"], defaultBrowserType: "chromium" });

test("centers the reading book chooser within the cafe when the viewport center differs", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.route("**/api/features", (route) => route.fulfill({ json: { auth: true } }));
  await page.route("**/api/auth/me", (route) => route.fulfill({
    json: { user: { id: "reader", email: "reader@example.com", display_name: "Reader", role: "user" } },
  }));
  await page.route("**/api/bookku/visit", (route) => route.fulfill({ json: {} }));
  await page.route("**/api/bookku", (route) => route.fulfill({
    json: {
      books: [{ id: "book", title: "달빛 도서관", total_pages: 56, current_page: 0 }],
      records: [], furniture: [], room: {}, coins: 0, earnedDays: 0,
    },
  }));

  await page.goto("/", { waitUntil: "domcontentloaded" });
  await page.addStyleTag({ content: ".bk-shell { width: 360px; margin-inline: 2px auto; }" });
  await page.getByRole("link", { name: "오늘도 책 읽기" }).click();
  const dialog = page.getByRole("dialog", { name: "오늘 읽은 책 고르기" });
  await expect(dialog).toBeVisible();
  await expect.poll(async () => dialog.evaluate((element) => {
    const shell = element.closest(".bk-shell")!.getBoundingClientRect();
    const panel = element.getBoundingClientRect();
    return [panel.left - shell.left, shell.right - panel.right];
  })).toEqual([12, 12]);
  await dialog.getByRole("button", { name: "닫기" }).click();
  await expect(dialog).toBeHidden();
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
  await page.keyboard.press("Escape");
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
  await expect(page.getByRole("dialog", { name: "새 책 등록하기" })).toBeVisible();
  await page.getByLabel("책 제목").fill("별빛 도서관");
  await page.getByLabel("저자").fill("독서 테스트");
  await page.getByLabel("전체 쪽수").fill("80");
  await page.getByRole("button", { name: "책 등록하기" }).click();

  await page.getByLabel("오늘 마지막으로 읽은 쪽").fill("15");
  await page.getByLabel("책을 읽고 어떤 느낌이 들었나요?").fill("별이 예뻤어요.");
  await page.getByRole("button", { name: "그림 그리기" }).click();
  const canvas = page.getByLabel("그림 그리기 도화지");
  await expect(canvas).toBeVisible();
  const bounds = (await canvas.boundingBox())!;
  await page.mouse.move(bounds.x + 25, bounds.y + 25);
  await page.mouse.down();
  await page.mouse.move(bounds.x + 100, bounds.y + 70, { steps: 6 });
  await page.mouse.up();
  await page.getByRole("button", { name: "실행 취소" }).click();
  await page.getByRole("button", { name: "다시 실행" }).click();
  await page.getByRole("button", { name: "사진 첨부" }).click();
  await page.getByLabel("독서 사진").setInputFiles("frontend/public/icons/icon-192.png");
  await expect(page.getByAltText("첨부 사진")).toBeVisible();
  await page.getByRole("button", { name: "기뻐요" }).click();
  await page.getByRole("button", { name: "내 독서 일기 저장하기" }).click();
  await expect(page.getByText("별이 예뻤어요.")).toBeVisible();
  await expect(page.getByText("15쪽 읽었어요")).toBeVisible();
  await page.reload();
  await expect(page.getByText("별이 예뻤어요.")).toBeVisible();
  await page.getByRole("link", { name: "내 기록", exact: true }).click();
  await expect(page.getByText("이번 달 출석")).toBeVisible();
  await page.getByRole("button", { name: "사진 확대" }).click();
  await expect(page.getByRole("dialog", { name: "사진" })).toBeVisible();
  await expect(page.getByRole("dialog").getByAltText("사진")).toBeVisible();
  await page.getByRole("button", { name: "닫기" }).click();
  await page.getByRole("link", { name: "기록 수정" }).click();
  await page.getByLabel("오늘 마지막으로 읽은 쪽").fill("18");
  await page.getByRole("button", { name: "내 독서 일기 저장하기" }).click();
  await expect(page.getByText("18쪽 읽었어요")).toBeVisible();
  await expect(page.locator(".bk-coin")).toContainText("10");

  await page.getByRole("link", { name: "북카페", exact: true }).click();
  await page.getByRole("button", { name: "대표 책 1번 추가" }).click();
  const featured = page.getByRole("dialog", { name: "대표 책 고르기" });
  await featured.getByRole("button", { name: /별빛 도서관/ }).click();
  await expect(featured.getByRole("button", { name: /별빛 도서관/ })).toHaveAttribute("aria-pressed", "true");
  await featured.getByRole("button", { name: "닫기" }).click();
  await expect(page.getByRole("link", { name: /별빛 도서관, .* 읽음/ })).toBeVisible();
  await page.getByRole("button", { name: "대표 책 변경" }).click();
  await expect(featured).toBeVisible();
  await featured.getByRole("button", { name: "닫기" }).click();
  await page.getByRole("link", { name: "꾸미기", exact: true }).click();
  await page.getByRole("button", { name: "내 가구", exact: true }).click();
  await page.getByRole("button", { name: "미리보기", exact: true }).click();
  await page.getByRole("button", { name: "꾸미기 완료!" }).click();
  await expect(page.getByText("북카페를 꾸몄어요.")).toBeVisible();

  if (process.env.E2E_CAPTURE_DIR) {
    for (const path of ["/", "/books", "/decorate", "/journal"]) {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await page.screenshot({ path: join(process.env.E2E_CAPTURE_DIR, (path.slice(1) || "home") + ".png"), fullPage: true });
    }
  }
});
