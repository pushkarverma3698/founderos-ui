import { url } from "../base.js";
import { useEffect, useState } from "react";
import { MetricsSchema, type Metrics } from "@founderos/contract";

const REFRESH_MS = 30_000;

/** Decisions waiting and the median answer time. Null until the BFF has answered. */
export function useMetrics(): Metrics | null {
  const [metrics, setMetrics] = useState<Metrics | null>(null);

  useEffect(() => {
    let live = true;
    const load = () =>
      fetch(url("/api/metrics"))
        .then((r) => r.json())
        .then((body) => {
          const parsed = MetricsSchema.safeParse(body);
          if (live && parsed.success) setMetrics(parsed.data);
        })
        // allow-failopen: a missed refresh keeps the last metrics; the next tick retries
        .catch(() => undefined);
    void load();
    const timer = setInterval(() => void load(), REFRESH_MS);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, []);

  return metrics;
}
