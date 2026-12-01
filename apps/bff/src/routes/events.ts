import { Hono } from "hono";
import { streamSSE } from "hono/streaming";
import { EventSchema } from "@founderos/contract";
import type { Deps } from "./deps.js";

export function eventRoutes({ adapter }: Deps): Hono {
  const r = new Hono();
  r.get("/api/events", (c) =>
    streamSSE(c, async (stream) => {
      const done = new Promise<void>((resolve) => stream.onAbort(resolve));
      const unsubscribe = adapter.subscribe((event) => {
        void stream.writeSSE({ event: event.type, data: JSON.stringify(EventSchema.parse(event)) });
      });
      await stream.writeSSE({ event: "ready", data: "{}" });
      await done;
      unsubscribe();
    }),
  );
  return r;
}
