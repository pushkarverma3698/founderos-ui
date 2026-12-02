import { url } from "../../base.js";
import { useEffect, useState } from "react";
import { TripListSchema, type TripList } from "@founderos/contract";

/** The drive log from the BFF; null until it answers. Refreshes every 30 s. */
export function useTrips(): TripList | null {
  const [list, setList] = useState<TripList | null>(null);
  useEffect(() => {
    let live = true;
    const load = () =>
      fetch(url("/api/trips"))
        .then((r) => r.json())
        .then((body) => {
          const parsed = TripListSchema.safeParse(body);
          if (live && parsed.success) setList(parsed.data);
        })
        // allow-failopen: a missed refresh keeps the last list; the next tick retries
        .catch(() => undefined);
    void load();
    const timer = setInterval(() => void load(), 30_000);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, []);
  return list;
}
