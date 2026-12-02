import { test, expect } from "@playwright/test";

test("release: the sheet shows the line, Merge now asks for a card, the Brief carries the line", async ({ page }, info) => {
  await page.goto("/watch?project=lantern");
  const sheet = page.getByTestId("sheet");
  await expect(sheet).toHaveAttribute("data-project", "lantern");
  await expect(sheet.getByTestId("release-line")).toContainText(/^beta 4 ahead · promotion #44 CI green · merges itself at \d\d:\d\d · prod 100efb92 since /);
  await sheet.getByTestId("merge-now").click();
  await expect(sheet.getByTestId("confirm-card")).toContainText("Merge PR 44 on lantern");
  await page.waitForTimeout(450);
  await page.screenshot({ path: `e2e-screenshots/release-sheet-${info.project.name}.png` });

  await page.goto("/watch?project=harbor");
  await expect(page.getByTestId("release-line")).toContainText("beta 2 ahead, no promotion PR");
  await expect(page.getByTestId("merge-now")).toHaveCount(0);

  await page.context().setExtraHTTPHeaders({ "Tailscale-User-Login": `release-${info.project.name}@example.com` });
  await page.goto("/brief");
  await expect(page.getByTestId("brief-release").first()).toContainText("beta");
  await page.screenshot({ path: `e2e-screenshots/release-brief-${info.project.name}.png` });
});

test("release: 'is it promoted?' over the voice channel answers with the line", async ({ request }) => {
  const res = await request.post("/api/commands", { data: { text: "is it promoted", channel: "voice" } });
  expect(res.status()).toBe(200);
  const body = (await res.json()) as { status: string; data: { text: string } };
  expect(body.status).toBe("ok");
  expect(body.data.text).toContain("Lantern: beta 4 ahead · promotion #44 CI green");
});
