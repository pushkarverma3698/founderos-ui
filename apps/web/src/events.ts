import { url } from "./base.js";
import { EventSchema, type Event as FoEvent } from "@founderos/contract";

export type EventsStatus = "connecting" | "live" | "reconnecting";

const TYPES = ["run.started", "merge", "decision.new"] as const;

/** One SSE data payload to a typed Event, or null when it is not one. */
export function parseFrame(data: string): FoEvent | null {
  try {
    const parsed = EventSchema.safeParse(JSON.parse(data));
    return parsed.success ? parsed.data : null;
  } catch {
    // allow-failopen: a frame that is not JSON is not an event; the stream goes on
    return null;
  }
}

/** The slice of EventSource this client uses, so a test can drive it without a browser. */
export interface Source {
  readyState: number;
  addEventListener(type: string, fn: (e: MessageEvent) => void): void;
  onerror: ((e: Event) => void) | null;
  close(): void;
}

export interface ConnectOptions {
  url?: string;
  retryMs?: number;
  make?: (url: string) => Source;
}

const CLOSED = 2;

/**
 * Subscribes to /api/events. The browser retries a dropped stream by itself and sends Last-Event-ID;
 * when it gives up (readyState CLOSED) this opens a new one with `?lastEventId=` so nothing missed is lost.
 * Returns the stop function.
 */
export function connectEvents(onEvent: (e: FoEvent) => void, onStatus: (s: EventsStatus) => void, opts: ConnectOptions = {}): () => void {
  const base = opts.url ?? url("/api/events");
  const retryMs = opts.retryMs ?? 2000;
  const make = opts.make ?? ((u: string): Source => new EventSource(u));
  let lastId: string | undefined;
  let source: Source | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stopped = false;

  const open = (): void => {
    const es = make(lastId === undefined ? base : `${base}?lastEventId=${encodeURIComponent(lastId)}`);
    source = es;
    onStatus("connecting");
    es.addEventListener("ready", () => onStatus("live"));
    for (const type of TYPES) {
      es.addEventListener(type, (m) => {
        if (m.lastEventId) lastId = m.lastEventId;
        const event = parseFrame(String(m.data));
        if (event) onEvent(event);
      });
    }
    es.onerror = () => {
      if (stopped) return;
      onStatus("reconnecting");
      if (es.readyState === CLOSED) {
        es.close();
        timer = setTimeout(open, retryMs);
      }
    };
  };

  open();
  return () => {
    stopped = true;
    if (timer) clearTimeout(timer);
    source?.close();
  };
}
