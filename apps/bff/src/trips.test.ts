import { describe, expect, it } from "vitest";
import { TripListSchema, mapLink } from "@founderos/contract";
import { createApp } from "./app.js";
import { createMockAdapter } from "./adapters/mock.js";

// Invented coordinates, not a real place.
const PARK = { lat: 12.34567, lng: 98.76543 };
const call = (app: ReturnType<typeof createApp>, path: string, body?: unknown, user = "a@example.test") =>
  app.request(path, { method: body === undefined ? "GET" : "POST", headers: { "content-type": "application/json", "Tailscale-User-Login": user }, body: body === undefined ? undefined : JSON.stringify(body) });
const list = async (app: ReturnType<typeof createApp>, user?: string) => TripListSchema.parse(await (await call(app, "/api/trips", undefined, user)).json());

describe("trips", () => {
  it("starts empty, with no park spot", async () => {
    expect(await list(createApp(createMockAdapter()))).toEqual({ trips: [], parked: null });
  });

  it("an open trip has no park spot; finishing the same id fills it in and sets the spot", async () => {
    const app = createApp(createMockAdapter());
    const open = { id: "t1", startedAt: "2026-12-02T08:00:00.000Z", start: { lat: 1.5, lng: 2.5 } };
    expect((await call(app, "/api/trips", open)).status).toBe(201);
    expect(await list(app)).toMatchObject({ trips: [open], parked: null });
    await call(app, "/api/trips", { ...open, endedAt: "2026-12-02T08:40:00.000Z", end: PARK });
    const out = await list(app);
    expect(out.trips).toHaveLength(1);
    expect(out.parked).toEqual({ tripId: "t1", at: "2026-12-02T08:40:00.000Z", ...PARK });
  });

  it("a trip with no location (permission denied) keeps its times and does not move the park spot", async () => {
    const app = createApp(createMockAdapter());
    await call(app, "/api/trips", { id: "a", startedAt: "2026-12-02T08:00:00.000Z", endedAt: "2026-12-02T08:10:00.000Z", end: PARK });
    await call(app, "/api/trips", { id: "b", startedAt: "2026-12-02T09:00:00.000Z", endedAt: "2026-12-02T09:20:00.000Z" });
    const out = await list(app);
    expect(out.trips.map((t) => t.id)).toEqual(["b", "a"]);
    expect(out.parked?.tripId).toBe("a");
  });

  it("keeps each user's trips apart", async () => {
    const app = createApp(createMockAdapter());
    await call(app, "/api/trips", { id: "a", startedAt: "2026-12-02T08:00:00.000Z" }, "x@example.test");
    expect((await list(app, "y@example.test")).trips).toEqual([]);
  });

  it("rejects bad bodies", async () => {
    const app = createApp(createMockAdapter());
    for (const bad of [{}, { id: "a", startedAt: "yesterday" }, { id: "a", startedAt: "2026-12-02T08:00:00.000Z", start: { lat: 999, lng: 0 } }, { id: "a", startedAt: "2026-12-02T08:00:00.000Z", endedAt: "2026-12-02T07:00:00.000Z" }]) {
      expect((await call(app, "/api/trips", bad)).status).toBe(400);
    }
  });
});

describe("mapLink", () => {
  it("builds a geo: URI on Android and an OpenStreetMap link elsewhere, with no third-party lookup", () => {
    expect(mapLink(PARK, "android")).toBe("geo:12.34567,98.76543?q=12.34567,98.76543(Car)");
    expect(mapLink(PARK, "other")).toBe("https://www.openstreetmap.org/?mlat=12.34567&mlon=98.76543#map=17/12.34567/98.76543");
  });
});
