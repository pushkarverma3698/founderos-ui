import { test, expect, type Page } from "@playwright/test";

/** A private, in-page queue so these tests do not depend on how many decisions the shared mock BFF has left. */
async function mockQueue(page: Page, reasons: string[]): Promise<void> {
  let rows = reasons.map((reason, i) => ({
    id: `v${i}`, projectId: "demo", taskId: `T-${i + 1}`, title: `Voice row ${i}`, question: `Question number ${i}?`,
    default: "Go ahead", reason, reversible: true, askedAt: new Date(Date.now() - (reasons.length - i) * 60_000).toISOString(), status: "waiting",
  }));
  await page.route("**/api/decisions", (route) => route.fulfill({ json: { decisions: rows } }));
  await page.route("**/api/decisions/*/*", (route) => {
    const [, id, action] = new URL(route.request().url()).pathname.match(/decisions\/([^/]+)\/([^/]+)$/) ?? [];
    if (action !== "undo") rows = rows.filter((r) => r.id !== id);
    return route.fulfill({ json: { id, action, state: action === "undo" ? "cancelled" : "held", commitAt: new Date(Date.now() + 10_000).toISOString() } });
  });
}

/** A SpeechRecognition that hears `window.__say` when the orb is tapped a second time (stop). */
async function fakeRecognition(page: Page, say: string): Promise<void> {
  await page.addInitScript((words) => {
    class Fake {
      lang = "";
      continuous = false;
      interimResults = false;
      onresult: ((e: unknown) => void) | null = null;
      onerror: ((e: unknown) => void) | null = null;
      onend: (() => void) | null = null;
      start() {}
      stop() {
        this.onresult?.({ results: { length: 1, 0: { isFinal: true, 0: { transcript: words } } } });
        this.onend?.();
      }
      abort() {
        this.onend?.();
      }
    }
    Object.defineProperty(window, "SpeechRecognition", { value: Fake, configurable: true });
    Object.defineProperty(window, "webkitSpeechRecognition", { value: Fake, configurable: true });
  }, say);
}

test("voice: without SpeechRecognition there is no mic and Decide and Ask still work", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, "SpeechRecognition", { value: undefined, configurable: true });
    Object.defineProperty(window, "webkitSpeechRecognition", { value: undefined, configurable: true });
  });
  await page.goto("/decide");
  await expect(page.getByTestId("take-default")).toBeVisible();
  await expect(page.getByTestId("orb")).toHaveCount(0);
  await page.getByTestId("later").click();
  await expect(page.getByTestId("undo-bar")).toBeVisible();
  await page.goto("/ask");
  await expect(page.getByTestId("idea-text")).toBeVisible();
  await expect(page.getByTestId("orb")).toHaveCount(0);
  await page.getByTestId("idea-text").fill("Add a dark mode");
  await expect(page.getByTestId("preview")).toBeEnabled();
});

test("voice: 'take the default' through the orb takes the default in Decide", async ({ page }, info) => {
  await fakeRecognition(page, "um, take the default please");
  await mockQueue(page, ["other", "other"]);
  await page.goto("/decide");
  await expect(page.getByTestId("question")).toHaveText("Question number 0?");
  await expect(page.getByTestId("chip")).toHaveText("2 need you");
  const orb = page.getByTestId("orb");
  await expect(orb).toHaveAttribute("data-state", "idle");
  await orb.click();
  await expect(orb).toHaveAttribute("data-state", "listening");
  await expect(page.getByTestId("orb-label")).toContainText("Listening");
  await page.waitForTimeout(500);
  await page.screenshot({ path: `e2e-screenshots/voice-listening-${info.project.name}.png` });
  await orb.click();
  await expect(page.getByTestId("heard")).toContainText("take the default");
  await expect(page.getByTestId("undo-bar")).toContainText("Took the default");
  await expect(page.getByTestId("chip")).toHaveText("1 need you");
  await expect(page.getByTestId("question")).toHaveText("Question number 1?");
  await expect(orb).toHaveAttribute("data-state", "idle");
  await page.waitForTimeout(500);
  await page.screenshot({ path: `e2e-screenshots/voice-decide-${info.project.name}.png` });
});

test("voice: a gated row ignores 'yes do it'", async ({ page }) => {
  await fakeRecognition(page, "yes do it");
  await mockQueue(page, ["money"]);
  await page.goto("/decide");
  await expect(page.getByTestId("card-why")).toContainText("This spends money.");
  await page.getByTestId("orb").click();
  await page.getByTestId("orb").click();
  await expect(page.getByTestId("heard")).toContainText("yes do it");
  await page.waitForTimeout(500);
  await expect(page.getByTestId("question")).toHaveText("Question number 0?");
  await expect(page.getByTestId("chip")).toHaveText("1 need you");
  await expect(page.getByTestId("undo-bar")).toHaveCount(0);
});

test("voice: the orb dictates an idea in Ask", async ({ page }, info) => {
  await fakeRecognition(page, "Add a dark mode to the dashboard");
  await page.goto("/ask");
  await page.getByTestId("orb").click();
  await expect(page.getByTestId("orb")).toHaveAttribute("data-state", "listening");
  await page.getByTestId("orb").click();
  await expect(page.getByTestId("idea-text")).toHaveValue("Add a dark mode to the dashboard");
  await page.waitForTimeout(500);
  await page.screenshot({ path: `e2e-screenshots/voice-ask-${info.project.name}.png` });
});
