import type { ParkSpot, Trip, TripList } from "@founderos/contract";

const KEEP = 200;

/** Per user, the trips the phone reported. In memory: a restart forgets them, and nothing leaves the BFF. */
export type TripStore = {
  /** Add the trip, or replace the one with the same id (connect posts it open, disconnect posts it finished). */
  upsert(user: string, trip: Trip): void;
  list(user: string): TripList;
};

export function createTripStore(): TripStore {
  const byUser = new Map<string, Trip[]>();
  return {
    upsert(user, trip) {
      const rest = (byUser.get(user) ?? []).filter((t) => t.id !== trip.id);
      byUser.set(user, [...rest, trip].sort((a, b) => Date.parse(a.startedAt) - Date.parse(b.startedAt)).slice(-KEEP));
    },
    list(user) {
      const trips = [...(byUser.get(user) ?? [])].reverse();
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
