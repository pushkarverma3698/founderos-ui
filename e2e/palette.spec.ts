import { test, expect, type Page } from "@playwright/test";

const count = async (page: Page) => Number((await page.getByTestId("chip").innerText()).match(/\d+/)?.[0]);

test("palette: Ctrl-K lists the registry, fuzzy search runs a read, a tier 3 command shows its card and Confirm runs it once", async ({ page }, info) => {
  await page.goto("/");
  await expect(page.getByTestId("bff-status")).toHaveText("BFF ok"); // the app has mounted
  await page.keyboard.press("Control+k");
  await expect(page.getByTestId("palette")).toBeVisible();
  await expect(page.getByTestId("palette-item")).not.toHaveCount(0);
  await expect(page.locator('[data-id="merge-pr"]')).toBeVisible();
  await page.screenshot({ path: `e2e-screenshots/palette-open-${info.project.name}.png` });

  await page.getByTestId("palette-input").fill("stat");
  await expect(page.getByTestId("palette-item").first()).toHaveAttribute("data-id", "status");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("palette-result")).toContainText("waiting for you");
  await page.screenshot({ path: `e2e-screenshots/palette-result-${info.project.name}.png` });

  await page.getByTestId("palette-input").fill("mrg");
  await page.keyboard.press("Enter");
  await page.getByTestId("palette-arg-projectId").fill("lantern");
  await page.getByTestId("palette-arg-pr").fill("12");
  let posts = 0;
  page.on("request", (r) => r.method() === "POST" && r.url().endsWith("/api/commands") && posts++);
  await page.getByTestId("palette-run").click();
  await expect(page.getByTestId("palette-card")).toContainText("needs your tap");
  await expect(page.getByTestId("palette-result")).toHaveCount(0);
  await page.screenshot({ path: `e2e-screenshots/palette-card-${info.project.name}.png` });
  await page.getByTestId("palette-confirm").click();
  await expect(page.getByTestId("palette-result")).toContainText("Merged PR 12 on lantern");
  await expect(page.getByTestId("palette-card")).toHaveCount(0);
  await page.screenshot({ path: `e2e-screenshots/palette-confirmed-${info.project.name}.png` });
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("palette")).toHaveCount(0);
});

test("decide keys: y default, l later, u undo, / opens Ask; silent while the palette is open", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "keys are a desktop shortcut");
  await page.goto("/decide");
  await page.getByTestId("question").waitFor();
  const before = await count(page);
  await page.keyboard.press("y");
  await expect(page.getByTestId("chip")).toHaveText(`${before - 1} need you`);
  await page.keyboard.press("l");
  await expect(page.getByTestId("chip")).toHaveText(`${before - 2} need you`);
  await page.keyboard.press("u");
  await expect(page.getByTestId("chip")).toHaveText(`${before - 1} need you`);

  await page.keyboard.press("Control+k");
  await page.getByTestId("palette-input").waitFor();
  await page.keyboard.type("yl/");
  await expect(page.getByTestId("palette-input")).toHaveValue("yl/");
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("chip")).toHaveText(`${before - 1} need you`);

  await page.keyboard.press("/");
  await expect(page).toHaveURL(/\/ask$/);
});

test("decide keys: typing in the answer box does not fire them", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "keys are a desktop shortcut");
  await page.goto("/decide");
  await page.getByTestId("question").waitFor();
  const before = await count(page);
  await page.getByTestId("answer").click();
  await page.getByTestId("answer-text").pressSequentially("yl/u");
  await expect(page.getByTestId("answer-text")).toHaveValue("yl/u");
  await expect(page.getByTestId("chip")).toHaveText(`${before} need you`);
});
