import { test, expect } from "@playwright/test";

test("home shows BFF ok and screenshots", async ({ page }, info) => {
  await page.goto("/");
  await expect(page.getByTestId("bff-status")).toHaveText("BFF ok");
  await page.screenshot({ path: `e2e-screenshots/${info.project.name}.png`, fullPage: true });
});
