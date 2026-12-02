import type { Trip } from "@founderos/contract";

/** "40 min", "1 h 05 min", or "driving" while the trip has no end yet. */
export function duration(t: Trip): string {
  if (!t.endedAt) return "driving";
  const min = Math.max(0, Math.round((Date.parse(t.endedAt) - Date.parse(t.startedAt)) / 60_000));
  return min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, "0")} min`;
}

/** Local day and time, for example "Wed 2 Dec, 08:00". */
export function when(iso: string): string {
  return new Date(iso).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}
