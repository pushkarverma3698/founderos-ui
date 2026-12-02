import { z } from "zod";

/** A place the phone reported. It goes to the BFF only; nothing here is ever sent to a third party. */
export const LatLngSchema = z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) });
export type LatLng = z.infer<typeof LatLngSchema>;

/**
 * One drive, as the phone saw it over the car's Bluetooth. `id` is made on the phone at connect, so posting the same trip
 * again at disconnect fills it in. A denied location permission leaves `start` or `end` out; the time is still kept.
 */
export const TripSchema = z.object({
  id: z.string().min(1).max(64),
  startedAt: z.string().datetime({ offset: true }),
  start: LatLngSchema.optional(),
  endedAt: z.string().datetime({ offset: true }).optional(),
  end: LatLngSchema.optional(),
});
export type Trip = z.infer<typeof TripSchema>;

/** Where the car was left: the end of the latest finished trip that had a location. */
export const ParkSpotSchema = z.object({ tripId: z.string(), at: z.string(), lat: z.number(), lng: z.number() });
export type ParkSpot = z.infer<typeof ParkSpotSchema>;

export const TripListSchema = z.object({ trips: z.array(TripSchema), parked: ParkSpotSchema.nullable() });
export type TripList = z.infer<typeof TripListSchema>;

/** `geo:` opens the phone's own map app; anywhere else an OpenStreetMap link is built here, with no request made. */
export function mapLink(p: LatLng, platform: "android" | "other"): string {
  const lat = p.lat.toFixed(5);
  const lng = p.lng.toFixed(5);
  return platform === "android" ? `geo:${lat},${lng}?q=${lat},${lng}(Car)` : `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lng}#map=17/${lat}/${lng}`;
}
