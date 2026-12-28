import { Hono } from "hono";
import { HealthSchema } from "@founderos/contract";
import { tailscaleAuth } from "./auth.js";
import { createAdapter } from "./adapters/index.js";
import type { Adapter } from "./adapters/types.js";
import { mockAsk } from "./ask/mock.js";
import type { AskFn } from "./ask/types.js";
import { askRoutes } from "./routes/ask.js";
import { createCardStore, type CardStore } from "./commands/cards.js";
import { createDecisionService } from "./decisions.js";
import { jsonOnlyWrites } from "./json-only.js";
import { createMetricsStore, withMetrics, type MetricsStore } from "./metrics.js";
import { briefRoutes } from "./routes/brief.js";
import { commandRoutes } from "./routes/commands.js";
import { approvalRoutes } from "./routes/approvals.js";
import { decisionRoutes } from "./routes/decisions.js";
import { eventRoutes } from "./routes/events.js";
import { ideaRoutes } from "./routes/ideas.js";
import { metricsRoutes } from "./routes/metrics.js";
import { needsRoutes } from "./routes/needs.js";
import { pushRoutes, type PushDeps } from "./routes/push.js";
import { projectRoutes } from "./routes/projects.js";
import { createSeenStore, type SeenStore } from "./seen.js";
import { createJournalStore, type JournalStore } from "./journal.js";
import { createTripStore, type TripStore } from "./trips.js";
import { startupRoutes } from "./routes/startups.js";
import { tripRoutes } from "./routes/trips.js";
import { mountStatic } from "./static.js";

export interface AppOptions {
  /** Logins allowed through Tailscale Serve. Undefined leaves the app open (dev, mock, e2e). */
  allowedLogins?: string[];
  /** Directory of the built web app to serve with an SPA fallback. */
  webDist?: string;
  /** Where decision timings are kept. Defaults to an in-memory store. */
  metrics?: MetricsStore;
  /** Where issued tap cards are kept. Defaults to a bounded in-memory store. */
  cards?: CardStore;
  /** Where each user's "last seen" Brief time is kept. Defaults to memory. */
  seen?: SeenStore;
  /** Where the phone's drive log is kept. Defaults to memory. */
  trips?: TripStore;
  /** Where what ran ok is kept, for the drive summary. Defaults to memory. */
  journal?: JournalStore;
  /** Answers /api/ask. Defaults to the canned mock; the live server passes the `claude -p` runner. */
  ask?: AskFn;
  /** Web Push wiring. Undefined leaves the push routes unmounted. */
  push?: PushDeps;
}

export function createApp(
  rawAdapter: Adapter,
  decisions?: ReturnType<typeof createDecisionService>,
  opts: AppOptions = {},
): Hono {
  const app = new Hono();
  if (opts.allowedLogins) app.use("*", tailscaleAuth(opts.allowedLogins));
  app.use("*", jsonOnlyWrites);
  const metrics = opts.metrics ?? createMetricsStore();
  const adapter = withMetrics(rawAdapter, metrics);
  const deps = { adapter, decisions: decisions ?? createDecisionService(adapter), metrics, seen: opts.seen ?? createSeenStore(), trips: opts.trips ?? createTripStore(), journal: opts.journal ?? createJournalStore(), cards: opts.cards ?? createCardStore(), ask: opts.ask ?? mockAsk };
  app.get("/api/health", (c) => c.json(HealthSchema.parse(opts.push ? { ok: true, push: opts.push.publicKey ? "on" : "off" } : { ok: true })));
  for (const mount of [briefRoutes, commandRoutes, decisionRoutes, projectRoutes, ideaRoutes, eventRoutes, metricsRoutes, needsRoutes, tripRoutes, startupRoutes, approvalRoutes, askRoutes]) app.route("/", mount(deps));
  if (opts.push) app.route("/", pushRoutes(opts.push));
  if (opts.webDist) mountStatic(app, opts.webDist);
  return app;
}

export const app = createApp(createAdapter(process.env.ADAPTER));
