import { test, expect } from "./fixtures";

test("startups: browse, search past the filter, open a dossier, copy the message, Back returns to the list", async ({ page, context }, info) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/");
  await page.getByTestId("nav-startups").click();
  await expect(page.getByTestId("startup-row")).toHaveCount(1);
  await page.getByTestId("filter-all").click();
  await expect(page.getByTestId("startup-row")).toHaveCount(3);
  // Nothing may run off the side of the phone, the mode tabs included.
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  const width = page.viewportSize()?.width ?? 0;
  for (const link of await page.getByRole("navigation", { name: "Mode" }).getByRole("link").all()) {
    const box = await link.boundingBox();
    expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(width);
  }
  await page.screenshot({ path: `e2e-screenshots/startups-list-${info.project.name}.png` });

  await page.getByTestId("filter-todo").click();
  await page.getByTestId("startups-search").fill("ledger");
  await expect(page.getByTestId("startup-row")).toHaveCount(1);
  await expect(page.getByTestId("startup-row")).toContainText("Ledgerleaf");

  await page.getByTestId("startups-search").fill("netherlands");
  await page.getByTestId("startup-row").click();
  const detail = page.getByTestId("startup-detail");
  await expect(detail).toContainText("Tidewater Robotics");
  await expect(detail.getByTestId("startup-fact")).toHaveCount(3);
  await expect(detail.getByTestId("startup-person")).toContainText("Ada Mockman");
  await expect(page).toHaveURL(/\/startups\?id=s-1$/);
  await page.getByTestId("copy-draft").click();
  await expect(page.getByTestId("copy-draft")).toHaveText("Copied");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain("Hi Ada");
  await page.screenshot({ path: `e2e-screenshots/startups-detail-${info.project.name}.png`, fullPage: true });

  await page.goBack();
  await expect(detail).toHaveCount(0);
  await expect(page.getByTestId("startups-search")).toHaveValue("netherlands");
});

test("startups: a link opens one startup, and its back button shows the list", async ({ page }) => {
  await page.goto("/startups?id=s-3");
  await expect(page.getByTestId("startup-detail")).toContainText("Quietgrid");
  await expect(page.getByTestId("startup-undug")).toBeVisible();
  await page.getByTestId("startup-back").click();
  await expect(page).toHaveURL(/\/startups$/);
  await expect(page.getByTestId("startups-search")).toBeVisible();
  await page.goto("/startups?id=gone");
  await expect(page.getByTestId("startup-missing")).toBeVisible();
});
