import { useEffect, useState } from "react";
import { MetricsSchema, headerText, type Metrics as MetricsData } from "@founderos/contract";

const REFRESH_MS = 30_000;

/** "3 waiting, median 3h 10m" for the header. Renders nothing until the BFF has answered. */
export function Metrics() {
  const [metrics, setMetrics] = useState<MetricsData | null>(null);

  useEffect(() => {
    let live = true;
    const load = () =>
      fetch("/api/metrics")
        .then((r) => r.json())
        .then((body) => {
          const parsed = MetricsSchema.safeParse(body);
          if (live && parsed.success) setMetrics(parsed.data);
        })
        .catch(() => undefined);
    void load();
    const timer = setInterval(() => void load(), REFRESH_MS);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, []);

  if (!metrics) return null;
  return (
    <p className="metrics" data-testid="metrics" title={metrics.summary}>
      {headerText(metrics)}
    </p>
  );
}
