import { serve } from "@hono/node-server";
import { join } from "node:path";
import { createAdapter } from "./adapters/index.js";
import { createApp } from "./app.js";
import { createMetricsStore } from "./metrics.js";

const port = Number(process.env.PORT ?? 8787);
const dataDir = process.env.DATA_DIR ?? ".data";
const app = createApp(createAdapter(process.env.ADAPTER), undefined, createMetricsStore(join(dataDir, "metrics.json")));
serve({ fetch: app.fetch, port }, () => {
  console.log(`bff listening on ${port}`);
});
