import { test, expect } from "@playwright/test";

test("decide: reversible defaults are one batch line, not cards; Hold turns them back into cards", async ({ page }, info) => {
  await page.goto("/decide");
  const batch = page.getByTestId("auto-batch");
  await expect(batch).toBeVisible();
  await expect(batch).toContainText("I'll do");
  await page.waitForTimeout(500);
  await page.screenshot({ path: `e2e-screenshots/decide-auto-${info.project.name}.png` });
  const chip = Number((await page.getByTestId("chip").innerText()).match(/\d+/)?.[0]);
  await page.getByTestId("auto-hold").click();
  await expect(batch).toBeHidden();
  await expect(page.getByTestId("chip")).not.toHaveText(`${chip} need you`);
});

test("decide: left alone, the batch runs itself and says what it did", async ({ page }) => {
  // One mock BFF serves every spec: answer the POST here so the shared rows stay for the other specs. The route itself is in act-or-ask.test.ts.
  const sent: string[][] = [];
  await page.route("**/api/needs/auto", async (route) => {
    const { ids } = route.request().postDataJSON() as { ids: string[] };
    sent.push(ids);
    await route.fulfill({ json: { done: ids, skipped: [] } });
  });
  await page.goto("/decide");
  await expect(page.getByTestId("auto-batch")).toBeVisible();
  await expect(page.getByTestId("auto-done")).toContainText(/Took \d+ default/, { timeout: 15_000 });
  expect(sent).toHaveLength(1);
  expect(sent[0].length).toBeGreaterThan(0);
});
