import { test, expect } from "@playwright/test";

const demo = `http://localhost:${process.env.E2E_DEMO_PORT ?? "8792"}/demo`;
type Row = { id: string; status: string; kind?: string; askedAt: string };

test("decide: a stuck PR shows with its reason and default, ranked by age, counted in the chip", async ({ page }, info) => {
  const list = async (): Promise<Row[]> => ((await (await page.request.get(`${demo}/api/decisions`)).json()) as { decisions: Row[] }).decisions;
  await page.goto(`${demo}/`);
  // Home's first API calls race for the session cookie (static files set none); let them settle so the "later" posts land in the session the page keeps.
  await page.waitForLoadState("networkidle");
  const waiting = (await list()).filter((d) => d.status === "waiting").sort((a, b) => a.askedAt.localeCompare(b.askedAt));
  const stuck = waiting.find((d) => d.kind === "stuck-pr");
  expect(stuck).toBeTruthy();
  // This visitor's own session: put everything older out of the way so the stuck PR is the card on top.
  for (const d of waiting.slice(0, waiting.indexOf(stuck!))) await page.request.post(`${demo}/api/decisions/${d.id}/later`, { data: {} });
  await page.goto(`${demo}/decide`);
  await expect(page.getByTestId("question")).toContainText("will not merge");
  await expect(page.getByTestId("card-meta")).toContainText("PR #65");
  await expect(page.getByTestId("card-default")).toContainText("Fix the PR body");
  await expect(page.getByTestId("chip")).toHaveText(/^\d+ need you$/);
  const link = page.getByTestId("card-why").getByRole("link");
  await expect(link).toHaveAttribute("target", "_blank");
  await expect(link).toHaveAttribute("rel", "noopener noreferrer");
  const href = (await link.getAttribute("href"))!;
  expect(href).toMatch(/^https?:\/\//);
  // The PR host is not real: answer it locally so the popup lands on the PR url.
  await page.context().route(href, (r) => r.fulfill({ contentType: "text/html", body: "<title>PR</title>" }));
  const [popup] = await Promise.all([page.waitForEvent("popup"), link.click()]);
  expect(popup.url()).toBe(href);
  await popup.close();
  await page.context().unroute(href);
  await page.waitForTimeout(500);
  await page.screenshot({ path: `e2e-screenshots/decide-stuck-pr-${info.project.name}.png` });
});
