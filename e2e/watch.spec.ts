import { test, expect, type Page } from "./fixtures";

// The mock BFF emits run.started, merge and decision.new in turn. The first merge a page sees is the one emitted event we assert on.
async function firstMerge(page: Page) {
  const watch = page.getByTestId("watch");
  await expect(watch).toHaveAttribute("data-merges", "1", { timeout: 40_000 });
  const project = await watch.getAttribute("data-last-merge");
  expect(project).toBeTruthy();
  return project as string;
}

test("watch: the ring shows every project, a merge pulses one node, a tap opens the sheet", async ({ page }, info) => {
  await page.goto("/watch");
  await expect(page.getByTestId("scene")).toBeVisible();
  await expect(page.getByTestId("watch")).toHaveAttribute("data-view", "scene");
  await expect(page.locator(".wnode")).toHaveCount(7);
  // Five mode tabs must all stay on screen, phone included.
  const width = page.viewportSize()?.width ?? 0;
  for (const link of await page.getByRole("navigation", { name: "Mode" }).getByRole("link").all()) {
    const box = await link.boundingBox();
    expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(width);
  }
  // Seeded data: a builder is running, and decisions wait on the ring. The other viewport's run may have started more.
  await expect(page.getByTestId("node-pinwheel")).toHaveAttribute("data-running", /^[1-9]\d*$/);
  // One satellite per running builder, three at most. Both are read in one go, as a run can start in between.
  const satellites = () =>
    page.getByTestId("node-pinwheel").evaluate((node) => {
      const shown = node.querySelectorAll('[data-testid="sat-pinwheel"]').length;
      return shown > 0 && shown === Math.min(Number(node.getAttribute("data-running")), 3);
    });
  await expect.poll(satellites).toBe(true);
  await expect(page.locator('.wnode:not([data-waiting="0"]) .wnode__count').first()).toBeVisible();
  await page.screenshot({ path: `e2e-screenshots/watch-3d-${info.project.name}.png` });

  const project = await firstMerge(page);
  await expect(page.locator('.wnode[data-pulses="1"]')).toHaveCount(1);
  await expect(page.getByTestId(`node-${project}`)).toHaveAttribute("data-pulses", "1");
  await expect(page.getByTestId(`node-${project}`).locator(".wnode__pulse")).toHaveCount(1);
  await page.screenshot({ path: `e2e-screenshots/watch-3d-pulse-${info.project.name}.png` });

  await page.getByTestId("node-harbor").click();
  const sheet = page.getByTestId("sheet");
  await expect(sheet).toHaveAttribute("data-project", "harbor");
  await expect(sheet).toContainText("Retry failed invoice exports");
  await expect(sheet.getByTestId("decide-link").first()).toHaveAttribute("href", "/decide");
  await page.waitForTimeout(450); // let the sheet finish its 360ms rise
  await page.screenshot({ path: `e2e-screenshots/watch-sheet-${info.project.name}.png` });
  await page.keyboard.press("Escape");
  await expect(sheet).toHaveCount(0);
});

test.describe("reduced motion", () => {
  test("watch: the list shows the same facts and the same pulse", async ({ page }, info) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/watch");
    await expect(page.getByTestId("watch")).toHaveAttribute("data-view", "list");
    await expect(page.getByTestId("scene")).toHaveCount(0);
    await expect(page.locator(".wrow")).toHaveCount(7);
    await expect(page.getByTestId("row-pinwheel")).toContainText(/[1-9]\d* running/);
    await expect(page.getByTestId("view-toggle")).toHaveCount(0);
    const project = await firstMerge(page);
    await expect(page.locator('.wrow[data-pulses="1"]')).toHaveCount(1);
    await expect(page.getByTestId(`row-${project}`)).toContainText("1 merged");
    await page.screenshot({ path: `e2e-screenshots/watch-list-${info.project.name}.png` });
  });
});

test("watch: Drive mode gets the list, and the Ask link opens the project's sheet", async ({ page }) => {
  await page.goto("/watch?drive=1");
  await expect(page.getByTestId("watch")).toHaveAttribute("data-view", "list");
  await page.goto("/watch?project=harbor");
  await expect(page.getByTestId("sheet")).toHaveAttribute("data-project", "harbor");
});

test("watch: the list toggle works without reduced motion", async ({ page }) => {
  await page.goto("/watch");
  await page.getByTestId("view-toggle").click();
  await expect(page.getByTestId("list2d")).toBeVisible();
});
