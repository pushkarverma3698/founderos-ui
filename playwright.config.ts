import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { defineConfig } from "@playwright/test";

const bffPort = process.env.E2E_BFF_PORT ?? "8787";
const demoPort = process.env.E2E_DEMO_PORT ?? "8792";
const webPort = process.env.E2E_WEB_PORT ?? "4173";
// A fresh BFF data dir per run, so a "seen" mark or metrics from an earlier run never leak into this one.
const dataDir = mkdtempSync(join(tmpdir(), "founderos-e2e-"));

export default defineConfig({
  testDir: "e2e",
  reporter: "list",
  workers: 1, // phone and desktop share one mock BFF, so decisions must be taken one project at a time
  // Workers off by default: requests a worker makes bypass page.route, so the mocked-queue specs would hit the real BFF. offline.spec turns them on.
  use: { baseURL: `http://localhost:${webPort}`, serviceWorkers: "block" },
  projects: [
    { name: "phone", use: { viewport: { width: 390, height: 844 } } },
    { name: "desktop", use: { viewport: { width: 1280, height: 800 } } },
  ],
  webServer: [
    {
      // The public demo process: mock only, serves the /demo/ build and a per-visitor /api.
      command: "pnpm --filter @founderos/bff start:demo",
      url: `http://localhost:${demoPort}/demo/api/health`,
      env: { PORT: demoPort, ADAPTER: "mock", WEB_DIST: join(process.cwd(), "apps/web/dist-demo"), EVENTS_RELEASE_MS: "0" },
      reuseExistingServer: false,
    },
    {
      command: "pnpm --filter @founderos/bff start",
      url: `http://localhost:${bffPort}/api/health`,
      env: { PORT: bffPort, DATA_DIR: dataDir, EVENTS_RELEASE_MS: "0" },
      reuseExistingServer: false,
    },
    {
      command: "pnpm --filter @founderos/web preview",
      url: `http://localhost:${webPort}`,
      env: { PORT: webPort, BFF_URL: `http://localhost:${bffPort}` },
      reuseExistingServer: false,
    },
  ],
});
