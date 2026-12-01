import { Hono } from "hono";
import { HealthSchema } from "@founderos/contract";

export const app = new Hono();

app.get("/api/health", (c) => c.json(HealthSchema.parse({ ok: true })));
