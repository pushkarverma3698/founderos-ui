import { test, expect, type Page } from "@playwright/test";

const count = async (page: Page) => Number((await page.getByTestId("chip").innerText()).match(/\d+/)?.[0]);

test("decide: take the default on 3 cards, undo one, the counter drops by 2", async ({ page }, info) => {
  await page.goto("/");
  await page.getByTestId("nav-decide").click();
  await expect(page).toHaveURL(/\/decide$/);
  await expect(page.getByTestId("question")).toBeVisible();
  await expect(page.getByTestId("card-meta")).toContainText("T-");
  await expect(page.getByTestId("card-default")).toContainText("Default:");
  await page.waitForTimeout(500); // let the headline finish rising
  await page.screenshot({ path: `e2e-screenshots/decide-card-${info.project.name}.png` });

  const before = await count(page);
  for (let i = 1; i <= 3; i++) {
    const q = await page.getByTestId("question").innerText();
    await page.getByTestId("take-default").click();
    await expect(page.getByTestId("undo-bar")).toBeVisible();
    await expect(page.getByTestId("chip")).toHaveText(`${before - i} need you`);
    await expect(page.getByTestId("question")).not.toHaveText(q);
  }
  await page.screenshot({ path: `e2e-screenshots/decide-undo-${info.project.name}.png` });
  await page.getByTestId("undo").click();
  await expect(page.getByTestId("chip")).toHaveText(`${before - 2} need you`);
});

test("decide: keys 1/2/3 and a typed answer", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "keys are a desktop shortcut");
  await page.goto("/decide");
  await page.getByTestId("question").waitFor();
  const before = await count(page);
  await page.keyboard.press("3");
  await expect(page.getByTestId("chip")).toHaveText(`${before - 1} need you`);
  await page.keyboard.press("2");
  await page.getByTestId("answer-text").fill("Go with the cheaper one");
  await page.getByTestId("answer-send").click();
  await expect(page.getByTestId("chip")).toHaveText(`${before - 2} need you`);
});

test("decide: a gated row says why and ignores swipes", async ({ page }) => {
  await page.goto("/decide");
  for (let i = 0; i < 12; i++) {
    if (/spends money|secret|sends something|you or your family|data for good|grants access/.test(await page.getByTestId("card-why").innerText())) break;
    await page.getByTestId("later").click();
    await page.waitForTimeout(200);
  }
  await expect(page.getByTestId("card-why")).toContainText(/This /);
  const q = await page.getByTestId("question").innerText();
  const box = (await page.getByTestId("question").boundingBox())!;
  await page.mouse.move(box.x + 20, box.y + 20);
  await page.mouse.down();
  await page.mouse.move(box.x + 220, box.y + 22, { steps: 8 });
  await page.mouse.up();
  await expect(page.getByTestId("question")).toHaveText(q);
});

test("decide: swipe right takes the default on an ordinary row", async ({ page }) => {
  await page.goto("/decide");
  await page.getByTestId("auto-hold").click(); // ordinary rows are the assistant's batch until he holds it
  for (let i = 0; i < 12; i++) {
    if (!/This /.test(await page.getByTestId("card-why").innerText())) break;
    await page.getByTestId("later").click();
    await page.waitForTimeout(200);
  }
  const q = await page.getByTestId("question").innerText();
  const box = (await page.getByTestId("question").boundingBox())!;
  await page.mouse.move(box.x + 20, box.y + 20);
  await page.mouse.down();
  await page.mouse.move(box.x + 220, box.y + 22, { steps: 8 });
  await page.mouse.up();
  await expect(page.getByTestId("question")).not.toHaveText(q);
});

test("decide: the empty state says Nothing needs you", async ({ page }) => {
  await page.route("**/api/decisions", (route) => route.fulfill({ json: { decisions: [] } }));
  await page.goto("/decide");
  await expect(page.getByTestId("empty")).toHaveText("Nothing needs you");
  await expect(page.getByTestId("chip")).toHaveText("All clear");
  await expect(page.getByTestId("take-default")).toHaveCount(0);
});
