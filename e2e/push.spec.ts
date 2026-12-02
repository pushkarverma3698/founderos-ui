import { test, expect } from "@playwright/test";

test.use({ serviceWorkers: "allow" });

test("install: manifest, icons and service worker are served", async ({ page, request }) => {
  await page.goto("/");
  const href = await page.locator('link[rel="manifest"]').getAttribute("href");
  const manifest = await (await request.get(href!)).json();
  expect(manifest).toMatchObject({ name: "FounderOS", display: "standalone", background_color: "#07061A" });
  const sizes = manifest.icons.map((i: { sizes: string }) => i.sizes);
  expect(sizes).toEqual(expect.arrayContaining(["192x192", "512x512"]));
  for (const icon of manifest.icons) {
    const res = await request.get(icon.src);
    expect(res.status()).toBe(200);
    expect(res.headers()["content-type"]).toContain("image/png");
  }
  const sw = await request.get("/sw.js");
  expect(sw.status()).toBe(200);
  expect(sw.headers()["content-type"]).toContain("javascript");
  const scope = await page.evaluate(async () => (await navigator.serviceWorker.ready).scope);
  expect(scope).toMatch(/\/$/);
});

test("push is off without VAPID keys: no switch, health says so", async ({ page, request }) => {
  expect((await (await request.get("/api/health")).json()).push).toBe("off");
  await page.goto("/");
  await expect(page.getByTestId("bff-status")).toHaveText("BFF ok");
  await expect(page.getByTestId("push-enable")).toHaveCount(0);
});

test("push on: the switch subscribes through a stubbed push service", async ({ page }, info) => {
  await page.route("**/api/push/key", (r) =>
    r.fulfill({ json: { enabled: true, publicKey: "BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U" } }),
  );
  let posted: unknown;
  await page.route("**/api/push/subscribe", (r) => {
    posted = r.request().postDataJSON();
    return r.fulfill({ json: { ok: true } });
  });
  await page.addInitScript(() => {
    // Headless Chromium reports "denied"; the stubbed prompt starts at "default" and flips to "granted".
    let permission: NotificationPermission = "default";
    Object.defineProperty(Notification, "permission", { get: () => permission });
    Notification.requestPermission = async () => (permission = "granted");
    const endpoint = "https://push.example/stub";
    const sub: PushSubscription = {
      endpoint,
      expirationTime: null,
      options: { applicationServerKey: null, userVisibleOnly: true },
      getKey: () => null,
      unsubscribe: async () => true,
      toJSON: () => ({ endpoint, keys: { p256dh: "k", auth: "a" } }),
    };
    PushManager.prototype.subscribe = async () => sub;
    PushManager.prototype.getSubscription = async () => null;
  });
  await page.goto("/");
  await page.getByTestId("push-enable").click();
  await expect(page.getByTestId("push-on")).toBeVisible();
  expect(posted).toEqual({ endpoint: "https://push.example/stub", keys: { p256dh: "k", auth: "a" } });
  await page.screenshot({ path: `e2e-screenshots/push-on-${info.project.name}.png` });
});
