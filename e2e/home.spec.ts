import { test, expect } from "@playwright/test";

const LOOKS = ["a", "b", "c"] as const;

for (const look of LOOKS) {
  test(`look ${look}: BFF ok and screenshot`, async ({ page }, info) => {
    await page.goto(`/?look=${look}`);
    await expect(page.getByTestId("bff-status")).toHaveText("BFF ok");
    await expect(page.getByTestId("backdrop-webgl")).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("data-look", look);
    await page.waitForTimeout(1500); // let the scene draw a few frames
    await page.screenshot({ path: `e2e-screenshots/look-${look}-${info.project.name}.png` });
  });
}

test("look is remembered and the switcher flips it", async ({ page }) => {
  await page.goto("/?look=b");
  await expect(page.locator("html")).toHaveAttribute("data-look", "b");
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("data-look", "b");
  await page.getByTestId("look-c").click();
  await expect(page.locator("html")).toHaveAttribute("data-look", "c");
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("data-look", "c");
});

test("reduced motion renders the 2D fallback", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await expect(page.getByTestId("backdrop-fallback")).toBeVisible();
  await expect(page.getByTestId("backdrop-webgl")).toHaveCount(0);
  await expect(page.getByTestId("bff-status")).toHaveText("BFF ok");
});

test("no WebGL renders the 2D fallback", async ({ page }) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
      if (type === "webgl" || type === "webgl2") return null;
      return (original as (t: string, ...r: unknown[]) => unknown).call(this, type, ...rest);
    } as typeof HTMLCanvasElement.prototype.getContext;
  });
  await page.goto("/");
  await expect(page.getByTestId("backdrop-fallback")).toBeVisible();
  await expect(page.getByTestId("backdrop-webgl")).toHaveCount(0);
});

test("header shows decisions waiting and median time", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByTestId("metrics")).toHaveText(/^\d+ waiting, median (–|<1m|\d+[dhm]( \d+[hm])?)$/);
});
