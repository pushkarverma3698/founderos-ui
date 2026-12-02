import { Hono } from "hono";
import { streamSSE } from "hono/streaming";
import { EventSchema } from "@founderos/contract";
import type { Event } from "@founderos/contract";
import type { Deps } from "./deps.js";

const KEEP = 200;
/** How long the adapter subscription outlives the last client, so a phone that drops and reconnects still gets its gap replayed. */
export const RELEASE_AFTER_MS = 5000;
// e2e sets 0 so one test's live feed cannot change the data the next test reads.
const releaseAfter = (): number => {
  const raw = Number(process.env.EVENTS_RELEASE_MS);
  return Number.isFinite(raw) && raw >= 0 && process.env.EVENTS_RELEASE_MS !== "" ? raw : RELEASE_AFTER_MS;
};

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
  let release: ReturnType<typeof setTimeout> | undefined;
  // One adapter subscription shared by every client. It outlives the last client by RELEASE_AFTER_MS so a reconnect gap
  // is replayed, then stops: an idle BFF does not keep polling, and the mock does not keep changing its data.
  const ensureSubscribed = (): void => {
    clearTimeout(release);
    release = undefined;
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
      if (live.size === 0) {
        clearTimeout(release);
        release = setTimeout(() => {
          if (live.size > 0) return;
          stop?.();
          stop = undefined;
        }, releaseAfter());
      }
    });
  });
  return r;
}
