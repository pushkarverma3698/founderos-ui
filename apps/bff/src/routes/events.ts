import { Hono } from "hono";
import { streamSSE } from "hono/streaming";
import { EventSchema } from "@founderos/contract";
import type { Event } from "@founderos/contract";
import type { Deps } from "./deps.js";

const KEEP = 200;

/**
 * SSE feed. Every frame carries an increasing `id`; a client that reconnects with Last-Event-ID
 * (header, or `?lastEventId=` for a client that cannot set headers) is replayed what it missed.
 */
export function eventRoutes({ adapter }: Deps): Hono {
  const r = new Hono();
  const log: Array<{ id: number; event: Event }> = [];
  const live = new Set<(entry: { id: number; event: Event }) => void>();
  let seq = 0;
  let stop: (() => void) | undefined;
  // One adapter subscription for the whole process, started on the first client, so the log keeps filling between connections.
  const ensureSubscribed = (): void => {
    stop ??= adapter.subscribe((raw) => {
      const entry = { id: ++seq, event: EventSchema.parse(raw) };
      log.push(entry);
      if (log.length > KEEP) log.shift();
      live.forEach((l) => l(entry));
    });
  };

  r.get("/api/events", (c) => {
    ensureSubscribed();
    const raw = c.req.header("last-event-id") ?? c.req.query("lastEventId");
    const last = raw !== undefined && /^\d+$/.test(raw) ? Number(raw) : undefined;
    return streamSSE(c, async (stream) => {
      const done = new Promise<void>((resolve) => stream.onAbort(resolve));
      const send = ({ id, event }: { id: number; event: Event }) => stream.writeSSE({ id: String(id), event: event.type, data: JSON.stringify(event) });
      // A last id above the newest one means the BFF restarted: nothing to replay.
      if (last !== undefined && last <= seq) for (const entry of log.filter((e) => e.id > last)) await send(entry);
      const onEntry = (entry: { id: number; event: Event }): void => void send(entry);
      live.add(onEntry);
      await stream.writeSSE({ event: "ready", data: JSON.stringify({ lastId: seq }) });
      await done;
      live.delete(onEntry);
    });
  });
  return r;
}
