import { test, expect } from "@playwright/test";

// Invented coordinates, not a real place.
test("watch: the drive log shows the park spot as a map link, and the trips", async ({ page, request }, info) => {
  const tag = info.project.name;
  const bff = process.env.E2E_BFF_PORT ?? "8787";
  const post = (body: object) => request.post(`http://127.0.0.1:${bff}/api/trips`, { data: body });
  expect((await post({ id: `${tag}-1`, startedAt: "2026-12-02T08:00:00.000Z", start: { lat: 12.3, lng: 98.7 }, endedAt: "2026-12-02T08:40:00.000Z", end: { lat: 12.34567, lng: 98.76543 } })).status()).toBe(201);
  expect((await post({ id: `${tag}-2`, startedAt: "2026-12-02T17:00:00.000Z", endedAt: "2026-12-02T18:05:00.000Z" })).status()).toBe(201);
  await page.goto("/watch");
  const trips = page.getByTestId("trips");
  await expect(trips).toBeVisible();
  await expect(page.getByTestId("park-link")).toHaveAttribute("href", "https://www.openstreetmap.org/?mlat=12.34567&mlon=98.76543#map=17/12.34567/98.76543");
  await expect(page.getByTestId("trip-row").filter({ hasText: "1 h 05 min" }).first()).toBeVisible(); // the phone run posted one too
  await trips.scrollIntoViewIfNeeded();
  await page.screenshot({ path: `e2e-screenshots/trips-${tag}.png`, fullPage: true });
});
