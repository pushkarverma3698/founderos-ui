import { test, expect } from "./fixtures";

// Replaces speechSynthesis so the test sees what is spoken and can fire the end event.
const FAKE_SPEECH = `
  window.__spoken = [];
  window.__cancels = 0;
  let current = null;
  window.SpeechSynthesisUtterance = function (text) { this.text = text; };
  Object.defineProperty(window, "speechSynthesis", { configurable: true, value: {
    speak(u) { window.__spoken.push(u.text); current = u; },
    cancel() { window.__cancels += 1; current = null; },
  } });
  window.__finish = () => { const u = current; current = null; if (u && u.onend) u.onend(); };
`;

test("brief: per-project lines, read aloud through the orb, mark seen", async ({ page }, info) => {
  await page.addInitScript(FAKE_SPEECH);
  // Phone and desktop share one BFF, so each is its own user and starts from the 24 h default.
  await page.context().setExtraHTTPHeaders({ "Tailscale-User-Login": `${info.project.name}@example.com` });
  await page.goto("/brief");
  await expect(page.getByTestId("brief-since")).toBeVisible();
  const first = page.getByTestId("brief-project").first();
  await expect(first.getByTestId("brief-headline")).not.toBeEmpty();
  // The 24 h default shows what moved, not only a standing red CI.
  await expect(page.getByTestId("pr-link").first()).toBeVisible();
  await expect(page.getByTestId("decide-link").first()).toBeVisible();
  expect(await page.getByTestId("answer-slot").boundingBox().then((b) => b?.height)).toBe(64);
  await expect(page.getByTestId("mark-seen")).toBeVisible();
  await expect(page.getByTestId("orb-label")).toHaveText("Tap the orb to read aloud");
  await page.waitForTimeout(600);
  await page.screenshot({ path: `e2e-screenshots/brief-${info.project.name}.png` });

  const requests: string[] = [];
  page.on("request", (r) => requests.push(r.url()));
  await page.getByTestId("orb").click();
  await expect(page.getByTestId("orb")).toHaveAttribute("data-state", "speaking");
  await expect(page.getByTestId("orb-label")).toHaveText("Speaking · tap to stop");
  const spoken = await page.evaluate(() => Reflect.get(window, "__spoken") as string[]);
  expect(spoken).toHaveLength(1);
  expect(spoken[0]).toContain(await first.getByTestId("brief-headline").innerText());
  await page.screenshot({ path: `e2e-screenshots/brief-speaking-${info.project.name}.png` });
  await page.getByTestId("orb").click();
  await expect(page.getByTestId("orb")).toHaveAttribute("data-state", "idle");
  expect(await page.evaluate(() => Reflect.get(window, "__cancels") as number)).toBeGreaterThan(0);
  expect(requests).toEqual([]);

  const before = await page.getByTestId("brief-since").innerText();
  await page.getByTestId("mark-seen").click();
  await expect(page.getByTestId("brief-since")).not.toHaveText(before);
  // Only a standing red CI is left: everything that moved before the mark is gone.
  const left = await page.getByTestId("brief-project").evaluateAll((els) => els.map((e) => e.getAttribute("data-ci")));
  expect(left.every((ci) => ci === "red")).toBe(true);
});

test("brief: links into Decide and to PRs", async ({ page }) => {
  await page.route("**/api/brief", (route) =>
    route.fulfill({
      json: {
        since: new Date(Date.now() - 3_600_000).toISOString(),
        generatedAt: new Date().toISOString(),
        projects: [
          {
            projectId: "lantern", name: "Lantern", ciState: "green", headline: "Lantern: 1 merged, 1 decision for you", detail: "Fix it. Ship it?",
            lines: [
              { kind: "merged", text: "Merged #4: Fix it", at: new Date().toISOString(), href: "https://example.invalid/pr/4" },
              { kind: "decision", text: "Needs you: Ship it?", at: new Date().toISOString(), href: "/decide" },
            ],
          },
        ],
      },
    }),
  );
  await page.goto("/brief");
  await expect(page.getByTestId("pr-link")).toHaveAttribute("href", "https://example.invalid/pr/4");
  await expect(page.getByTestId("decide-link")).toHaveAttribute("href", "/decide");
});

test("brief: empty state says when it was last seen", async ({ page }, info) => {
  await page.route("**/api/brief", (route) =>
    route.fulfill({ json: { since: new Date(Date.now() - 3_600_000).toISOString(), generatedAt: new Date().toISOString(), projects: [] } }),
  );
  await page.goto("/brief");
  await expect(page.getByTestId("brief-empty")).toHaveText(/^Nothing moved since \d{1,2}:\d{2} [ap]m(?: on \d{1,2} [A-Z][a-z]{2})?$/); // an hour ago is yesterday just after midnight
  await page.waitForTimeout(500);
  await page.screenshot({ path: `e2e-screenshots/brief-empty-${info.project.name}.png` });
});

test("brief: every merged line has one proof badge; a tap shows the bullets and the checks link", async ({ page }, info) => {
  await page.context().setExtraHTTPHeaders({ "Tailscale-User-Login": `proof-${info.project.name}@example.com` });
  await page.goto("/brief");
  await expect(page.getByTestId("pr-link").first()).toBeVisible();
  expect(await page.getByTestId("proof-badge").count()).toBe(await page.getByTestId("pr-link").count());
  const texts = await page.getByTestId("proof-badge").allInnerTexts();
  expect(texts).toContain("Verified");
  expect(texts).toContain("No proof");
  expect(texts.some((t) => /^\d+ not verified: \S/.test(t))).toBe(true);
  const gap = page.getByTestId("proof-badge").filter({ hasText: "not verified" }).first();
  await gap.scrollIntoViewIfNeeded();
  await gap.click();
  const panel = page.getByTestId("proof-panel");
  await expect(panel).toContainText("How it was verified");
  await expect(panel).toContainText("Not verified");
  await expect(panel.getByTestId("proof-checks")).toHaveAttribute("href", /\/pull\/\d+\/checks$/);
  await panel.getByTestId("proof-checks").scrollIntoViewIfNeeded();
  await page.waitForTimeout(500);
  await page.screenshot({ path: `e2e-screenshots/brief-proof-${info.project.name}.png` });
});
