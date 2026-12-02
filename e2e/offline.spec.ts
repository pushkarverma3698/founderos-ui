import { test, expect } from "@playwright/test";

test.use({ serviceWorkers: "allow" });

test("offline: last state stays readable, two answers queue, then arrive once each", async ({ page, context }, info) => {
  await page.goto("/decide");
  await page.getByTestId("question").waitFor();
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload(); // now the worker controls the page and has cached the shell and the reads
  await page.getByTestId("question").waitFor();
  const before = Number((await page.getByTestId("chip").innerText()).match(/\d+/)?.[0]);

  const posts: { url: string; key: string; status: number }[] = [];
  page.on("response", (r) => {
    const q = r.request();
    if (q.method() === "POST" && /\/api\/decisions\/[^/]+\/(default|later|answer)$/.test(r.url())) {
      posts.push({ url: r.url(), key: q.headers()["idempotency-key"] ?? "", status: r.status() });
    }
  });

  await context.setOffline(true);
  await page.reload(); // the app opens from cache, not a blank page
  await expect(page.getByTestId("question")).toBeVisible();
  const first = await page.getByTestId("question").innerText();
  await page.getByTestId("take-default").click();
  await expect(page.getByTestId("queued")).toContainText("1 queued");
  await expect(page.getByTestId("question")).not.toHaveText(first);
  await page.getByTestId("later").click();
  await expect(page.getByTestId("queued")).toContainText("2 queued");
  await expect(page.getByTestId("chip")).toHaveText(`${before - 2} need you`);
  await page.waitForTimeout(400);
  await page.screenshot({ path: `e2e-screenshots/offline-queued-${info.project.name}.png` });
  expect(posts).toEqual([]);

  await context.setOffline(false);
  await expect(page.getByTestId("queued")).toBeHidden({ timeout: 20_000 });
  await expect.poll(() => posts.filter((p) => p.status === 200).length).toBe(2);
  expect(new Set(posts.map((p) => p.key)).size).toBe(2);
  expect(posts.every((p) => p.key !== "")).toBe(true);
  await expect(page.getByTestId("chip")).toHaveText(`${before - 2} need you`);
  await page.waitForTimeout(1_000);
  expect(posts.length).toBe(2); // nothing resent
});

test("offline: the demo caches under its own scope", async ({ page, context }) => {
  const demo = `http://localhost:${process.env.E2E_DEMO_PORT ?? "8792"}`;
  await page.goto(`${demo}/demo/decide`);
  await page.getByTestId("question").waitFor();
  const scope = await page.evaluate(async () => (await navigator.serviceWorker.ready).scope);
  expect(scope).toBe(`${demo}/demo/`);
  await page.reload();
  await page.getByTestId("question").waitFor();
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByTestId("question")).toBeVisible();
  await context.setOffline(false);
});
