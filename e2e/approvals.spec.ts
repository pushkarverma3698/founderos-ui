import { test, expect } from "./fixtures";

test("approvals: Decide lists pending FounderOS approvals; one tap approves, the row says so", async ({ page }, info) => {
  await page.goto("/");
  await page.getByTestId("nav-decide").click();
  const rows = page.getByTestId("approval");
  await expect(rows.first()).toBeVisible();
  await expect(page.getByTestId("approval-summary").first()).not.toBeEmpty();
  await expect(page.getByTestId("approval-preview").first()).not.toBeEmpty();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  await page.locator('[data-testid="approvals"]').scrollIntoViewIfNeeded();
  await page.screenshot({ path: `e2e-screenshots/decide-approvals-${info.project.name}.png` });
  const before = await rows.count();
  await rows.first().getByTestId("approve").click();
  await expect(page.getByTestId("approval-said").first()).toHaveText("Approved");
  await expect(rows).toHaveCount(before - 1);
});
