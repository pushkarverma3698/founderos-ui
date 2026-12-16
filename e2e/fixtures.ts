import { test as base, type Browser, type BrowserContext } from "@playwright/test";

// The app speaks through speechSynthesis. On the self-hosted Mac runner Chromium hands that to the OS voice,
// so a CI run talked out loud through the founder's speakers. Every context starts with a silent stand-in that
// still fires onend, so speaking flows finish. A spec that needs to see what was said installs its own fake after this.
const SILENT_SPEECH = `
  window.SpeechSynthesisUtterance = function (text) { this.text = text; };
  Object.defineProperty(window, "speechSynthesis", { configurable: true, value: {
    speak(u) { setTimeout(() => { if (u && u.onend) u.onend(); }, 0); },
    cancel() {}, pause() {}, resume() {}, getVoices() { return []; },
    speaking: false, pending: false, paused: false,
  } });
`;

async function silence(context: BrowserContext): Promise<BrowserContext> {
  await context.addInitScript(SILENT_SPEECH);
  return context;
}

export const test = base.extend<{ context: BrowserContext }, { silentBrowser: Browser }>({
  // Contexts a spec opens itself (demo.spec) go through browser.newContext.
  silentBrowser: [async ({ browser }, use) => {
    const open = browser.newContext.bind(browser);
    browser.newContext = async (...args) => silence(await open(...args));
    await use(browser);
  }, { scope: "worker", auto: true }],
  context: async ({ context }, use) => { await use(await silence(context)); },
});

export { expect, type Page } from "@playwright/test";
