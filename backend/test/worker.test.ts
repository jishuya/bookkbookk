import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { runInNewContext } from "node:vm";

test("worker limits push destinations and focuses or opens an app window", async () => {
  type Event = {
    data?: { json: () => object };
    notification?: { data: unknown; close: () => void };
    waitUntil: (result: Promise<unknown>) => void;
  };
  type Client = { url: string; focus: () => Promise<void>; navigate: (target: string) => Promise<Client> };
  const handlers = new Map<string, (event: Event) => void>();
  const notifications: { title: string; data: unknown }[] = [];
  const actions: string[] = [];
  let windows: Client[] = [];
  const src = await readFile(new URL("../../frontend/worker/sw.js", import.meta.url), "utf8");
  runInNewContext(src, {
    URL, STATIC_FILES: [],
    self: {
      location: { origin: "https://app.example.invalid" },
      addEventListener: (name: string, listener: (event: Event) => void) => handlers.set(name, listener),
      registration: {
        showNotification: async (title: string, options: { data: unknown }) => notifications.push({ title, data: options.data }),
      },
      clients: {
        matchAll: async () => windows,
        openWindow: async (target: string) => { actions.push(target); },
      },
    },
  });
  async function dispatch(name: string, value: Omit<Event, "waitUntil">) {
    let done: Promise<unknown> | undefined;
    handlers.get(name)?.({ ...value, waitUntil: (result) => { done = result; } });
    await done;
  }
  await dispatch("push", { data: { json: () => ({ title: "Test", body: "Test", path: "/settings" }) } });
  assert.equal(notifications[0].title, "Test");
  await dispatch("notificationclick", { notification: { data: notifications[0].data, close: () => {} } });
  assert.equal(actions.pop(), "https://app.example.invalid/settings");
  const client: Client = {
    url: "https://app.example.invalid/settings",
    focus: async () => { actions.push("focused"); },
    navigate: async (target) => { actions.push(target); return client; },
  };
  windows = [client];
  await dispatch("notificationclick", { notification: { data: { path: "/settings" }, close: () => {} } });
  assert.equal(actions.pop(), "focused");
  await dispatch("notificationclick", { notification: { data: { path: "https://external.example.invalid/" }, close: () => {} } });
  assert.deepEqual(actions, ["https://app.example.invalid/", "focused"]);
});
