import type { PushSubscription } from "@founderos/contract";
import { createJsonFile } from "./store.js";

export type SubscriptionStore = {
  list(): PushSubscription[];
  add(sub: PushSubscription): void;
  remove(endpoint: string): void;
  flush(): Promise<void>;
};

/** Browser subscriptions, keyed by endpoint so a re-subscribe replaces the old row. */
export function createSubscriptionStore(file?: string): SubscriptionStore {
  const f = createJsonFile<PushSubscription[]>(file, () => [], "push-subs");
  return {
    list: () => f.get(),
    add: (sub) => f.set([...f.get().filter((s) => s.endpoint !== sub.endpoint), sub]),
    remove: (endpoint) => f.set(f.get().filter((s) => s.endpoint !== endpoint)),
    flush: f.flush,
  };
}
