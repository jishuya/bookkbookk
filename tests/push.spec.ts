import { expect, test } from "@playwright/test";

test("push permissions, registration recovery, test action, and unsubscribe", async ({ page }) => {
  test.skip(process.env.E2E_PRODUCTION !== "1", "The worker is enabled in production builds.");
  const endpoint = "https://fcm.googleapis.com/fcm/send/browser-test";
  let registered = false;
  let allowRegister = false;
  let sendCount = 0;

  await page.addInitScript(({ endpoint }) => {
    let permission: NotificationPermission = "default";
    let nextPermission: NotificationPermission = "denied";
    let subscription: object | null = null;
    Object.defineProperty(Notification, "permission", { configurable: true, get: () => permission });
    Notification.requestPermission = async () => {
      permission = nextPermission;
      nextPermission = "granted";
      return permission;
    };
    window.addEventListener("test:reset-permission", () => { permission = "default"; });
    Object.defineProperty(PushManager.prototype, "getSubscription", { value: async () => subscription });
    Object.defineProperty(PushManager.prototype, "subscribe", { value: async () => {
      subscription = {
        endpoint,
        toJSON: () => ({ endpoint, keys: { p256dh: "fake", auth: "fake" } }),
        unsubscribe: async () => { subscription = null; return true; },
      };
      return subscription;
    } });
  }, { endpoint });
  await page.route("**/api/features", (route) => route.fulfill({ json: { auth: true, registration: true, push: true } }));
  await page.route("**/api/auth/me", (route) => route.fulfill({
    json: { user: { id: "local-test", email: "test@example.invalid", display_name: "Example", role: "admin" } },
  }));
  await page.route("**/api/bookku", (route) => route.fulfill({ json: {
    books: [], records: [], furniture: [], room: {}, coins: 0, earnedDays: 0,
  } }));
  await page.route("**/api/bookku/visit", (route) => route.fulfill({ status: 204 }));
  await page.route("**/api/push/**", (route) => {
    switch (new URL(route.request().url()).pathname) {
      case "/api/push/public-key": return route.fulfill({ json: { publicKey: "AA" } });
      case "/api/push/status": return route.fulfill({ json: { registered } });
      case "/api/push/subscribe":
        if (!allowRegister) return route.fulfill({ status: 502, json: { error: { code: "UNAVAILABLE", message: "Test failure" } } });
        registered = true;
        return route.fulfill({ status: 204 });
      case "/api/push/test":
        expect(route.request().postDataJSON().path).toBe("/settings");
        sendCount++;
        return route.fulfill({ status: 204 });
      case "/api/push/unsubscribe":
        registered = false;
        return route.fulfill({ status: 204 });
      default: return route.fulfill({ status: 404 });
    }
  });

  await page.goto("/settings");
  await page.getByRole("button", { name: "알림", exact: true }).click();
  await expect(page.getByRole("button", { name: "알림 켜기" })).toBeVisible();
  expect(await page.evaluate(() => Notification.permission)).toBe("default");
  await page.getByRole("button", { name: "알림 켜기" }).click();
  await expect(page.getByText("알림 권한을 거절했습니다.")).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event("test:reset-permission")));
  await page.getByRole("button", { name: "상태 다시 확인" }).click();
  await page.getByRole("button", { name: "알림 켜기" }).click();
  await expect(page.getByText("구독을 서버에 등록하지 못했습니다.")).toBeVisible();
  allowRegister = true;
  await page.getByRole("button", { name: "연결 복구" }).click();
  await expect(page.getByText("알림을 켰습니다.")).toBeVisible();
  await page.getByRole("button", { name: "시험 알림 보내기" }).click();
  await expect(page.getByText("시험 알림 요청을 보냈습니다.")).toBeVisible();
  expect(sendCount).toBe(1);
  await page.getByRole("button", { name: "구독 해제" }).click();
  await expect(page.getByText("알림을 껐습니다.")).toBeVisible();
  expect(registered).toBe(false);
});
