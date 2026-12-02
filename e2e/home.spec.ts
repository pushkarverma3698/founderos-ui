import { test, expect } from "@playwright/test";

test("home: chip, headline, orb and screenshot", async ({ page }, info) => {
  await page.goto("/");
  await expect(page.getByTestId("bff-status")).toHaveText("BFF ok");
  await expect(page.getByTestId("chip")).toHaveText(/^(\d+ need you|All clear)$/);
  await expect(page.getByTestId("headline")).toHaveText(/^(\d+ need you|All clear)\.$/);
  await expect(page.getByTestId("metrics")).not.toBeEmpty();
  await expect(page.getByTestId("orb")).toHaveAttribute("data-state", "idle");
  await expect(page.getByTestId("orb")).toHaveAttribute("aria-label", "Talk to FounderOS");
  await expect(page.getByTestId("orb-label")).toHaveText("Tap the orb to ask");
  const slot = await page.getByTestId("answer-slot").boundingBox();
  expect(slot?.height).toBe(64);
  await page.waitForTimeout(800);
  await page.screenshot({ path: `e2e-screenshots/voice-home-${info.project.name}.png` });
});

test("home: All clear at zero waiting", async ({ page }) => {
  await page.route("**/api/needs", (route) => route.fulfill({ json: { needs: [], count: 0 } }));
  await page.route("**/api/metrics", (route) =>
    route.fulfill({
      json: { waiting: 0, medianMs: null, previousMedianMs: null, changeMs: null, answered: 0, summary: "No answers yet" },
    }),
  );
  await page.goto("/");
  await expect(page.getByTestId("chip")).toHaveText("All clear");
  await expect(page.getByTestId("headline")).toHaveText("All clear.");
  await expect(page.getByTestId("metrics")).toHaveText("No answers yet");
});

test("home: the orb opens Ask", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("orb").click();
  await expect(page).toHaveURL(/\/ask$/);
  await expect(page.getByTestId("preview")).toBeDisabled();
});

test("?look= is ignored", async ({ page }) => {
  await page.goto("/?look=b");
  await expect(page.getByTestId("orb")).toBeVisible();
  await expect(page.locator("html")).not.toHaveAttribute("data-look", /.*/);
});

test("reduced motion stops every looping animation", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByTestId("orb")).toBeVisible();
  const looping = () =>
    page.evaluate(() =>
      document.getAnimations().filter((a) => a.effect?.getComputedTiming().iterations === Infinity).length,
    );
  expect(await looping()).toBeGreaterThan(0);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect.poll(looping).toBe(0);
});

test("the orb stays 3D in every state", async ({ page }) => {
  await page.goto("/");
  const orb = page.getByTestId("orb");
  for (const state of ["idle", "listening", "thinking", "speaking"]) {
    await orb.evaluate((el, s) => el.setAttribute("data-state", s), state);
    // Opacity below 1, a filter or clipped overflow on a preserve-3d box flattens it, and the sphere spins as a flat card.
    const flattened = await orb.evaluate((el) =>
      [el, ...el.querySelectorAll("*")]
        .map((node) => getComputedStyle(node))
        .filter((cs) => cs.transformStyle === "preserve-3d")
        .filter((cs) => cs.opacity !== "1" || cs.filter !== "none" || cs.overflow !== "visible").length,
    );
    expect(flattened, state).toBe(0);
  }
});

test("BFF down shows the down state", async ({ page }) => {
  await page.route("**/api/health", (route) => route.abort());
  await page.route("**/api/metrics", (route) => route.abort());
  await page.goto("/");
  await expect(page.getByTestId("bff-status")).toHaveText("BFF down");
  await expect(page.getByTestId("headline")).toHaveText("Can't reach the backend.");
  await expect(page.getByTestId("orb")).toBeVisible();
});
