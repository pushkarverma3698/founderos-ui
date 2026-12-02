import type { ParkSpot, Trip, TripList } from "@founderos/contract";
import { createJsonFile } from "./push/store.js";

const KEEP = 200;

/** Per user, the trips the phone reported. With a file they survive a restart (atomic JSON writes); nothing leaves the BFF. */
export type TripStore = {
  /** Add the trip, or replace the one with the same id (connect posts it open, disconnect posts it finished). */
  upsert(user: string, trip: Trip): void;
  list(user: string): TripList;
  /** Resolves once every write so far is on disk. */
  flush(): Promise<void>;
};

type ByUser = Record<string, Trip[]>;

export function createTripStore(file?: string): TripStore {
  const store = createJsonFile<ByUser>(file, () => ({}), "trips");
  const loaded = store.get();
  if (loaded === null || typeof loaded !== "object" || Array.isArray(loaded) || !Object.values(loaded).every(Array.isArray)) {
    // allow-failopen: a corrupt trips file starts empty rather than stopping the BFF; the next write replaces it
    console.error("trips: file unreadable, starting empty");
    store.set({});
  }
  return {
    flush: () => store.flush(),
    upsert(user, trip) {
      const rest = (store.get()[user] ?? []).filter((t) => t.id !== trip.id);
      store.set({ ...store.get(), [user]: [...rest, trip].sort((a, b) => Date.parse(a.startedAt) - Date.parse(b.startedAt)).slice(-KEEP) });
    },
    list(user) {
      const trips = [...(store.get()[user] ?? [])].reverse();
      let parked: ParkSpot | null = null;
      for (const t of trips) {
        if (t.endedAt && t.end) {
          parked = { tripId: t.id, at: t.endedAt, lat: t.end.lat, lng: t.end.lng };
          break;
        }
      }
      return { trips, parked };
    },
  };
}
