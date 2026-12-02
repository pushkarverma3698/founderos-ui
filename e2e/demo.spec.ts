import { test, expect } from "@playwright/test";

const demo = `http://localhost:${process.env.E2E_DEMO_PORT ?? "8792"}/demo`;

test("demo: /demo/ loads on mock data, modes work under the base path, screenshot", async ({ page }, info) => {
  await page.goto(`${demo}/`);
  await expect(page.getByTestId("bff-status")).toHaveText("BFF ok");
  await expect(page.getByTestId("chip")).toHaveText(/^(\d+ need you|All clear)$/);
  await page.waitForTimeout(800);
  await page.screenshot({ path: `e2e-screenshots/demo-home-${info.project.name}.png` });
  await page.getByTestId("nav-decide").click();
  await expect(page).toHaveURL(`${demo}/decide`);
  await expect(page.getByTestId("bff-status")).toHaveText("BFF ok");
  await page.screenshot({ path: `e2e-screenshots/demo-decide-${info.project.name}.png` });
  await page.goto(`${demo}/brief`);
  await expect(page.getByTestId("brief-headline").first()).toBeVisible();
});

test("demo: a visitor's snooze is theirs alone", async ({ browser }) => {
  const a = await (await browser.newContext()).newPage();
  const b = await (await browser.newContext()).newPage();
  const list = async (p: typeof a): Promise<{ id: string; status: string }[]> =>
    ((await (await p.request.get(`${demo}/api/decisions`)).json()) as { decisions: { id: string; status: string }[] }).decisions;
  const id = (await list(a)).find((d) => d.status === "waiting")?.id as string;
  await a.request.post(`${demo}/api/decisions/${id}/later`, { data: {} });
  expect((await list(a)).find((d) => d.id === id)?.status).not.toBe("waiting");
  expect((await list(b)).find((d) => d.id === id)?.status).toBe("waiting");
});
