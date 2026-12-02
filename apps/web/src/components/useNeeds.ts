import { url } from "../base.js";
import { useEffect, useState } from "react";
import { NeedListSchema, realNeeds, type NeedList } from "@founderos/contract";

const REFRESH_MS = 15_000;

/** Everything waiting on him: the one list behind the chip. Null until the BFF has answered. `refreshKey` reloads it at once, e.g. after a decision is answered. */
export function useNeeds(refreshKey: unknown): NeedList | null {
  const [list, setList] = useState<NeedList | null>(null);

  useEffect(() => {
    let live = true;
    const load = () =>
      fetch(url("/api/needs"))
        .then((r) => r.json())
        .then((body) => {
          const parsed = NeedListSchema.safeParse(body);
          if (live && parsed.success) setList(parsed.data);
        })
        // allow-failopen: a missed refresh keeps the last list; the next tick retries
        .catch(() => undefined);
    void load();
    const timer = setInterval(() => void load(), REFRESH_MS);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [refreshKey]);

  return list;
}

/**
 * The chip count. In Decide the local queue is the live count of decision cards (it drops the moment an answer is taken or queued offline),
 * so only the needs that are not cards (PRs to review) are added to it. Everywhere else the list's own count is used.
 */
export function chipCount(list: NeedList | null, queueLength: number | null): number | null {
  if (queueLength === null) return list ? list.count : null;
  if (!list) return null;
  return queueLength + realNeeds(list.needs).filter((n) => !n.action.decisionId).length;
}
