import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";

for (const failedEndpoint of ["features", "auth/me"]) {
  test(`opens login when /api/${failedEndpoint} cannot be reached`, async ({ page }) => {
    await page.route("**/api/features", (route) => failedEndpoint === "features"
      ? route.abort()
      : route.fulfill({ json: { auth: true, registration: true, push: false } }));
    await page.route("**/api/auth/me", (route) => route.abort());

    await page.goto("/books?view=all#saved");
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.locator(".bk-page-heading")).toHaveCount(0);
    await page.getByRole("link", { name: "이메일로 로그인" }).click();
    const login = page.getByRole("dialog", { name: "이메일로 로그인" });
    await expect(login).toBeVisible();

    await page.route("**/api/auth/login", (route) => route.fulfill({
      json: { user: { id: "reader", email: "reader@example.com", display_name: "Reader", role: "user" } },
    }));
    await page.route("**/api/bookku", (route) => route.abort());
    await login.getByLabel("이메일").fill("reader@example.com");
    await login.getByLabel("비밀번호", { exact: true }).fill("example-password");
    await login.getByRole("button", { name: "로그인", exact: true }).click();
    await expect(page).toHaveURL(/\/books\?view=all#saved$/);
    await expect(page.getByRole("heading", { name: "내 책장" })).toBeVisible();
  });
}

test("Kakao login returns to the login screen after cancellation", async ({ page }) => {
  test.skip(process.env.E2E_KAKAO !== "1", "Run against a local app with Kakao test settings.");
  await page.route("https://kauth.kakao.com/oauth/authorize?*", async (route) => {
    const authorization = new URL(route.request().url());
    const redirect = new URL(authorization.searchParams.get("redirect_uri")!);
    const state = authorization.searchParams.get("state");
    expect(state).toMatch(/^[a-f0-9]{64}$/);
    redirect.searchParams.set("state", state!);
    redirect.searchParams.set("error", "access_denied");
    await route.fulfill({ status: 302, headers: { location: redirect.href } });
  });
  await page.goto("/books?view=all#saved");
  await expect(page).toHaveURL(/\/login$/);
  const start = page.waitForRequest("**/api/auth/kakao/start");
  await page.getByRole("button", { name: "카카오로 계속하기" }).click();
  expect((await start).postDataJSON()).toEqual({ returnTo: "/books?view=all#saved" });
  await expect(page).toHaveURL(/\/login\?kakao=cancelled$/);
  await expect(page.getByRole("alert")).toHaveText("카카오 로그인을 취소했어요.");
  await expect(page.getByRole("button", { name: "카카오로 계속하기" })).toBeEnabled();
});

test("private routes, unknown routes, and backend health", async ({ page, request }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole("link", { name: "이메일로 로그인" })).toBeVisible();
  await expect(page.locator(".bk-page-heading")).toHaveCount(0);
  await page.goto("/books");
  await expect(page).toHaveURL(/\/login$/);
  expect((await request.get("/api/health")).ok()).toBeTruthy();
  await page.goto("/invalid");
  await expect(page.getByRole("heading", { name: "페이지를 찾을 수 없습니다" })).toBeVisible();
});

test("forms, feedback, nested dialogs, history, and API states", async ({ page }) => {
  test.skip(process.env.E2E_PRODUCTION === "1", "Development examples are excluded in production.");
  await page.goto("/dev/components");
  const submit = page.getByRole("button", { name: "예제 제출" });
  await submit.click();
  await expect(page.getByText("이메일 주소를 확인하세요.")).toBeVisible();
  await page.getByLabel("이메일", { exact: true }).fill("test@example.invalid");
  await page.getByLabel("비밀번호", { exact: true }).fill("local-test-password");
  await submit.click();
  await expect(page.getByRole("button", { name: "처리 중…" }).last()).toBeDisabled();
  await expect(page.getByText("예제 제출을 완료했습니다.")).toBeVisible();

  await page.getByRole("button", { name: "성공", exact: true }).click();
  await expect(page.getByText("저장했어요.")).toBeVisible();

  await page.getByRole("button", { name: "알림창", exact: true }).click();
  const alert = page.getByRole("dialog", { name: "요청 출처를 확인할 수 없습니다." });
  await expect(alert).toBeVisible();
  const alertArt = alert.locator(".feedback-modal-art");
  await expect(alertArt).toHaveJSProperty("complete", true);
  await expect.poll(() => alertArt.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);
  await alert.getByRole("button", { name: "확인", exact: true }).click();
  await expect(alert).toHaveCount(0);

  const successTrigger = page.getByRole("button", { name: "완료창", exact: true });
  await successTrigger.click();
  const success = page.getByRole("dialog", { name: "인증 이메일을 보냈어요!" });
  await expect(success).toHaveAccessibleDescription("이메일함을 확인해 주세요.");
  await expect(success.getByRole("button", { name: "취소", exact: true })).toHaveCount(0);
  await success.getByRole("button", { name: "닫기", exact: true }).click();
  await expect(successTrigger).toBeFocused();

  await page.getByRole("button", { name: "확인창", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: "취소", exact: true }).click();
  await expect(page.getByText("삭제를 취소했어요.")).toBeVisible();

  const trigger = page.getByRole("button", { name: "입력 모달" });
  await trigger.click();
  const memo = page.getByLabel("메모", { exact: true });
  await memo.fill("입력 중");
  await page.keyboard.press("Escape");
  const confirm = page.getByRole("dialog", { name: "메모를 닫을까요?" });
  await expect(confirm).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(confirm.locator(":focus")).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(confirm).toHaveCount(0);
  await expect(memo).toBeFocused();
  await expect(page.locator("body")).toHaveCSS("overflow", "hidden");
  await memo.fill("");
  await page.goBack();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(trigger).toBeFocused();
  await page.goForward();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator("body")).not.toHaveCSS("overflow", "hidden");
  await page.getByRole("button", { name: "바텀시트" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.getByRole("button", { name: "완료", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);

  await page.getByRole("button", { name: "정상", exact: true }).click();
  await expect(page.getByText("예제 데이터", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "빈 데이터", exact: true }).click();
  await expect(page.getByText("표시할 데이터가 없습니다.")).toBeVisible();
  await page.getByRole("button", { name: "오류", exact: true }).first().click();
  await expect(page.getByRole("button", { name: "다시 시도" })).toBeVisible();
  await page.getByRole("button", { name: "다시 시도" }).click();
  await expect(page.getByRole("button", { name: "다시 시도" })).toBeVisible();
  await page.getByRole("button", { name: "지연", exact: true }).click();
  await expect(page.getByText("불러오는 중…")).toBeVisible();
  await page.getByRole("button", { name: "취소", exact: true }).click();
  await expect(page.getByText("요청을 취소했습니다.")).toBeVisible();
});

test("account routes, cookie, and logout in two tabs", async ({ page, context }) => {
  test.skip(process.env.E2E_AUTH !== "1", "Set E2E_AUTH=1 against an isolated DB to exercise signup.");
  const email = `browser-${randomUUID()}@example.invalid`;
  const password = "temporary-browser-password";
  await page.goto("/account");
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole("button", { name: /가입 없이 체험하기/ })).toBeDisabled();
  await page.getByRole("link", { name: "이메일로 로그인" }).click();
  const login = page.getByRole("dialog", { name: "이메일로 로그인" });
  await expect(login).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(login).toBeHidden();
  await expect(page).toHaveURL(/\/login$/);
  await page.getByRole("link", { name: "이메일로 로그인" }).click();
  await login.getByRole("link", { name: "회원가입" }).click();
  await page.getByLabel("표시 이름").fill("브라우저 테스트");
  await page.getByLabel("이메일", { exact: true }).fill(email);
  await page.getByLabel("비밀번호", { exact: true }).fill(password);
  await page.getByRole("button", { name: "회원가입" }).click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByText(/^가입했어요\./)).toBeVisible();
  await expect(page.getByLabel("이메일", { exact: true })).toHaveValue(email);
  await expect(page.getByLabel("비밀번호", { exact: true })).toBeEmpty();
  if (process.env.E2E_MAIL_DIRECTORY) {
    const { readdir, readFile } = await import("node:fs/promises");
    const { join } = await import("node:path");
    const directory = process.env.E2E_MAIL_DIRECTORY;
    const messages = await Promise.all((await readdir(directory)).map(async (file) => JSON.parse(await readFile(join(directory, file), "utf8"))));
    const emailMessage = messages.find((message) => message.to === email);
    expect(emailMessage).toBeDefined();
    const mailTab = await context.newPage();
    await mailTab.goto(emailMessage.link);
    await mailTab.getByRole("button", { name: "이메일 확인하기" }).click();
    await expect(mailTab.getByText("이메일을 확인했어요.")).toBeVisible();
    await mailTab.close();
  }
  await page.getByLabel("비밀번호", { exact: true }).fill(password);
  await page.getByRole("button", { name: "로그인" }).click();
  await expect(page).toHaveURL(/\/account$/);
  const session = (await context.cookies()).find((cookie) => cookie.name.endsWith("_session"));
  expect(session?.httpOnly).toBe(true);
  if (process.env.E2E_PRODUCTION === "1") expect(session?.secure).toBe(true);
  await page.reload();
  await expect(page.getByLabel("이메일", { exact: true })).toHaveValue(email);
  const second = await context.newPage();
  await second.goto("/account");
  await expect(second.getByLabel("이메일", { exact: true })).toHaveValue(email);
  await second.getByRole("button", { name: "닫기" }).click();
  await page.bringToFront();
  await page.getByRole("textbox", { name: "닉네임" }).fill("<b>예</b>");
  await page.getByRole("button", { name: "변경하기" }).click();
  await expect(page.getByText("닉네임을 변경했습니다.")).toBeVisible();
  await expect(page).toHaveURL(/\/settings$/);
  await page.reload();
  await page.getByRole("button", { name: "프로필 수정" }).click();
  await expect(page.getByRole("textbox", { name: "닉네임" })).toHaveValue("<b>예</b>");
  await page.getByRole("button", { name: "닫기" }).click();
  if (process.env.E2E_PRODUCTION === "1") {
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    const authCache = await page.evaluate(async () => {
      for (const key of await caches.keys()) {
        const matches = await (await caches.open(key)).keys();
        if (matches.some(({ url }) => new URL(url).pathname.startsWith("/api/"))) return true;
      }
      return false;
    });
    expect(authCache).toBe(false);
  }
  await page.getByRole("button", { name: "로그아웃" }).click();
  await expect(second).toHaveURL(/\/login$/);

});

test("production files, manifest, and offline isolation", async ({ page, context, request }) => {
  test.skip(process.env.E2E_PRODUCTION !== "1", "Run against a production server.");
  await page.goto("/");
  await expect(page.getByRole("link", { name: "이메일로 로그인" })).toBeVisible();
  await expect(page.locator(".bk-page-heading")).toHaveCount(0);
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  const manifest = await request.get("/manifest.webmanifest");
  expect(manifest.ok()).toBeTruthy();
  const data = await manifest.json();
  expect(data.display).toBe("standalone");
  for (const icon of data.icons) expect((await request.get(icon.src)).ok()).toBeTruthy();
  expect((await request.get("/assets/missing.js")).status()).toBe(404);
  expect((await request.get("/api/dev/error")).status()).toBe(404);
  await page.goto("/dev/components");
  await expect(page.getByRole("heading", { name: "페이지를 찾을 수 없습니다" })).toBeVisible();
  const cached = await page.evaluate(async () =>
    (await Promise.all((await caches.keys()).map((key) => caches.open(key).then((cache) => cache.keys())))).flat().map((entry) => entry.url));
  expect(cached.length).toBeGreaterThan(0);
  expect(cached.every((url) => !new URL(url).pathname.startsWith("/api/"))).toBe(true);
  await context.setOffline(true);
  try {
    const apiFailed = await page.evaluate(() => fetch("/api/auth/me").then(() => false, () => true));
    expect(apiFailed).toBe(true);
    await page.goto("/books");
    await expect(page.getByRole("heading", { name: "인터넷에 연결할 수 없습니다" })).toBeVisible();
  } finally { await context.setOffline(false); }
});

test("disabled login leaves the public app and denies protected routes", async ({ page, request }) => {
  test.skip(process.env.E2E_AUTH_DISABLED !== "1", "Run against an explicit disabled-auth instance.");
  await page.goto("/settings");
  await expect(page.getByRole("heading", { name: "로그인을 사용할 수 없어요" })).toBeVisible();
  await expect(page.getByRole("link", { name: "로그인" })).toHaveCount(0);
  expect((await request.get("/api/auth/admin")).status()).toBe(403);
  await page.goto("/account");
  await expect(page.getByRole("heading", { name: "로그인을 사용할 수 없어요" })).toBeVisible();
});

test("an installed worker waits for consent before activating another build", async ({ page }) => {
  const live = process.env.E2E_UPDATE_LIVE;
  const next = process.env.E2E_UPDATE_NEXT;
  test.skip(!live || !next, "Supply two built directories on a disposable production instance.");
  if (!live || !next) return;
  const { cp, copyFile } = await import("node:fs/promises");
  const { join } = await import("node:path");
  await page.goto("/");
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  const oldWorker = await page.evaluate(async () => (await caches.keys()).sort());
  await cp(join(next, "assets"), join(live, "assets"), { recursive: true });
  for (const filename of ["index.html", "offline.html", "manifest.webmanifest", "sw.js"]) {
    await copyFile(join(next, filename), join(live, filename));
  }
  await page.evaluate(async () => { await (await navigator.serviceWorker.ready).update(); });
  await expect(page.getByText("새 버전을 적용할 수 있습니다.")).toBeVisible();
  await page.getByRole("button", { name: "나중에" }).click();
  await expect(page.getByText("새 버전을 나중에 적용하도록 선택했습니다.")).toBeVisible();
  await Promise.all([
    page.waitForEvent("framenavigated", { predicate: (frame) => frame === page.mainFrame() }),
    page.getByRole("button", { name: "지금 업데이트" }).click(),
  ]);
  await expect(page.getByRole("heading", { name: "검증용 두 번째 빌드" })).toBeVisible();
  const newWorker = await page.evaluate(async () => (await caches.keys()).sort());
  expect(newWorker).not.toEqual(oldWorker);
  expect(newWorker).toHaveLength(1);
});
