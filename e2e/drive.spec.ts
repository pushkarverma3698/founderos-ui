import { test, expect, type Page } from "@playwright/test";

type Probe = Window & { __heard?: string[]; __spoken?: string[]; __wake?: number };
type Row = { id: string; projectId: string; taskId: string; title: string; question: string; default: string; reason: string; reversible: boolean; askedAt: string; status: string };

/** A private queue. An undone row goes back to waiting, as the real BFF does. */
async function mockQueue(page: Page, reasons: string[]): Promise<void> {
  const all: Row[] = reasons.map((reason, i) => ({
    id: `d${i}`, projectId: "demo", taskId: `T-${i + 1}`, title: `Drive row ${i}`, question: `Question number ${i}?`,
    default: "Go ahead", reason, reversible: true, askedAt: new Date(Date.now() - (reasons.length - i) * 60_000).toISOString(), status: "waiting",
  }));
  const gone = new Set<string>();
  await page.route("**/api/decisions", (route) => route.fulfill({ json: { decisions: all.filter((r) => !gone.has(r.id)) } }));
  await page.route("**/api/decisions/*/*", (route) => {
    const [, id = "", action] = new URL(route.request().url()).pathname.match(/decisions\/([^/]+)\/([^/]+)$/) ?? [];
    if (action === "undo") gone.delete(id);
    else gone.add(id);
    return route.fulfill({ json: { id, action, state: action === "undo" ? "cancelled" : "held", commitAt: new Date(Date.now() + 10_000).toISOString() } });
  });
  await page.route("**/api/brief", (route) =>
    route.fulfill({ json: { since: new Date().toISOString(), generatedAt: new Date().toISOString(), projects: [{ projectId: "demo", name: "Demo", ciState: "green", lines: [], headline: "Demo shipped two builds", detail: "Nothing is red" }] } }),
  );
}

/** Speech stubs: recognition hears the next phrase in window.__heard; synthesis records what is said in window.__spoken. */
async function stubSpeech(page: Page, heard: string[]): Promise<void> {
  await page.addInitScript((phrases) => {
    const w: Probe = window;
    w.__heard = [...phrases];
    w.__spoken = [];
    w.__wake = 0;
    class Fake {
      lang = ""; continuous = false; interimResults = false;
      onresult: ((e: unknown) => void) | null = null; onerror: ((e: unknown) => void) | null = null; onend: (() => void) | null = null;
      start() {
        setTimeout(() => {
          const next = w.__heard?.shift();
          if (next) this.onresult?.({ results: { length: 1, 0: { isFinal: true, 0: { transcript: next } } } });
          this.onend?.();
        }, 150);
      }
      stop() { this.onend?.(); }
      abort() { this.onend?.(); }
    }
    Object.defineProperty(window, "SpeechRecognition", { value: Fake, configurable: true });
    Object.defineProperty(window, "webkitSpeechRecognition", { value: Fake, configurable: true });
    class Utter {
      onend: (() => void) | null = null; onerror: (() => void) | null = null; onboundary: unknown = null; lang = "";
      text: string;
      constructor(text: string) { this.text = text; }
    }
    Object.defineProperty(window, "SpeechSynthesisUtterance", { value: Utter, configurable: true });
    Object.defineProperty(window, "speechSynthesis", {
      configurable: true,
      value: { speak: (u: Utter) => { w.__spoken?.push(u.text); setTimeout(() => u.onend?.(), 80); }, cancel: () => {} },
    });
    Object.defineProperty(navigator, "wakeLock", {
      configurable: true,
      value: { request: async () => { w.__wake = (w.__wake ?? 0) + 1; return { release: async () => {} }; } },
    });
  }, heard);
}

const spoken = (page: Page) => page.evaluate(() => (window as Probe).__spoken ?? []);

test("drive: three decisions answered by voice, one undone, a money row skipped, wake lock held", async ({ page }, info) => {
  await stubSpeech(page, ["take the default", "yes", "undo", "later", "go ahead"]);
  await mockQueue(page, ["other", "money", "other", "other"]);
  await page.goto("/?drive=1");
  await expect(page.getByTestId("drive")).toBeVisible();
  await expect(page.getByTestId("drive-note")).toContainText("A locked screen stops the microphone");
  await expect(page.getByTestId("drive-note")).toContainText("The screen stays on");
  expect(await page.evaluate(() => (window as Probe).__wake ?? 0)).toBeGreaterThan(0);
  await page.screenshot({ path: `e2e-screenshots/drive-ready-${info.project.name}.png` });

  await page.getByTestId("drive-go").click();
  await expect.poll(async () => (await spoken(page)).includes("Took the default for demo T-1"), { timeout: 10000 }).toBe(true);
  await page.screenshot({ path: `e2e-screenshots/drive-took-${info.project.name}.png` });
  await expect.poll(async () => (await spoken(page)).includes("Undone for demo T-3"), { timeout: 15000 }).toBe(true);
  await expect.poll(async () => (await spoken(page)).includes("All clear. Eyes on the road."), { timeout: 15000 }).toBe(true);

  const said = await spoken(page);
  expect(said[0]).toBe("Demo shipped two builds. Nothing is red.");
  expect(said).toContain("Question number 0? Default: Go ahead.");
  expect(said).toContain("Question number 1? This spends money. This one is for the screen.");
  expect(said).toContain("Took the default for demo T-3");
  expect(said).toContain("Snoozed demo T-3 for 4 hours");
  expect(said.filter((s) => s === "Question number 2? Default: Go ahead.").length).toBe(2); // read again after the undo
  expect(said).toContain("Took the default for demo T-4");
  expect(said.filter((s) => s === "Question number 3? Default: Go ahead.").length).toBe(2); // the row in hand is read again after the undo
  await page.screenshot({ path: `e2e-screenshots/drive-done-${info.project.name}.png` });
});

test("drive: type is 32px or more, two buttons at most, nothing 3D or animated", async ({ page }) => {
  await stubSpeech(page, []);
  await mockQueue(page, ["other"]);
  await page.goto("/drive");
  await expect(page.getByTestId("drive")).toBeVisible();
  expect(await page.locator("button").count()).toBeLessThanOrEqual(2);
  await expect(page.getByTestId("orb")).toHaveCount(0);
  await expect(page.locator("canvas")).toHaveCount(0);
  const small = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>(".drive, .drive *")].filter((e) => e.textContent?.trim() && [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent?.trim()))
      .filter((e) => parseFloat(getComputedStyle(e).fontSize) < 32 || getComputedStyle(e).animationName !== "none").map((e) => e.className || e.tagName),
  );
  expect(small).toEqual([]);
});

test("drive: the header has a Drive pill", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("nav-drive").click();
  await expect(page).toHaveURL(/\/drive$/);
  await expect(page.getByTestId("drive")).toBeVisible();
});

test("drive: End drive says what was decided on this drive, once, and the next Brief shows the same line", async ({ page, request }, info) => {
  await stubSpeech(page, []);
  // End drive leaves the page, which drops window.__spoken: keep a copy that survives the navigation.
  await page.addInitScript(() => {
    const synth = window.speechSynthesis;
    const speak = synth.speak.bind(synth);
    synth.speak = (u) => {
      sessionStorage.setItem("said", JSON.stringify([...JSON.parse(sessionStorage.getItem("said") ?? "[]"), (u as SpeechSynthesisUtterance).text]));
      speak(u);
    };
  });
  await page.goto("/drive");
  await expect(page.getByTestId("drive")).toBeVisible();
  const startedAt = new Date().toISOString();
  const { decisions } = (await (await request.get("/api/decisions")).json()) as { decisions: Row[] };
  const row = decisions.find((d) => d.status === "waiting" && d.reason === "other" && d.default && !/^none/i.test(d.default));
  expect(row).toBeTruthy();
  const run = (body: unknown) => request.post("/api/commands", { data: body });
  expect((await run({ id: "take-default", channel: "voice", args: { decisionId: row?.id } })).status()).toBe(200);
  expect((await run({ id: "park", channel: "voice", args: { projectId: "lantern", taskId: "T-1" } })).status()).toBe(200);
  await page.screenshot({ path: `e2e-screenshots/drive-end-before-${info.project.name}.png` });

  await page.getByTestId("drive-end").dblclick();
  await expect(page).toHaveURL(/\/$/, { timeout: 5000 });
  const said = JSON.parse(await page.evaluate(() => sessionStorage.getItem("said") ?? "[]")) as string[];
  expect(said).toHaveLength(1); // the double tap did not say it twice
  expect(said[0]).toMatch(/^This drive: 1 answered \(1 took the default\), 1 parked; \d+ still waiting\.$/);
  await page.screenshot({ path: `e2e-screenshots/drive-end-after-${info.project.name}.png` });

  await request.post("/api/trips", { data: { id: `e2e-${Date.now()}`, startedAt, endedAt: new Date(Date.now() + 1000).toISOString() } });
  await page.goto("/brief");
  await expect(page.getByTestId("brief-drive")).toContainText(/^This drive: 1 answered \(1 took the default\), 1 parked/);
  await page.screenshot({ path: `e2e-screenshots/drive-end-brief-${info.project.name}.png` });
  // The mock BFF is shared by every spec: give the held choice back so the Decide specs still see a full queue.
  expect((await request.post(`/api/decisions/${row?.id}/undo`, { data: {} })).status()).toBe(200);
});
