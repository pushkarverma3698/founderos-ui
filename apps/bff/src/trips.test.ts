import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { TripListSchema, mapLink } from "@founderos/contract";
import { createApp } from "./app.js";
import { createMockAdapter } from "./adapters/mock.js";
import { createTripStore } from "./trips.js";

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

describe("trips persistence", () => {
  const mk = (i: number) => ({ id: `p${i}`, startedAt: new Date(Date.UTC(2026, 11, 2, 8, i)).toISOString(), start: { lat: 1.5, lng: 2.5 } });

  it("a new store on the same file reads the same trips back", async () => {
    const dir = mkdtempSync(join(tmpdir(), "trips-"));
    const file = join(dir, "sub", "trips.json");
    const a = createTripStore(file);
    a.upsert("u@example.test", mk(1));
    a.upsert("u@example.test", { ...mk(2), endedAt: "2026-12-02T09:00:00.000Z", end: PARK });
    await a.flush();
    const b = createTripStore(file);
    expect(b.list("u@example.test")).toEqual(a.list("u@example.test"));
    expect(b.list("u@example.test").trips).toHaveLength(2);
    expect(b.list("other@example.test").trips).toHaveLength(0);
  });

  it("keeps the per-user cap across a restart", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "trips-")), "trips.json");
    const a = createTripStore(file);
    for (let i = 0; i < 205; i++) a.upsert("u", mk(i));
    await a.flush();
    expect(createTripStore(file).list("u").trips).toHaveLength(200);
  });

  it("a corrupt or wrong-shaped file starts empty", () => {
    const dir = mkdtempSync(join(tmpdir(), "trips-"));
    const file = join(dir, "trips.json");
    writeFileSync(file, "{not json");
    expect(createTripStore(file).list("u")).toEqual({ trips: [], parked: null });
    writeFileSync(file, JSON.stringify({ u: "nope" }));
    expect(createTripStore(file).list("u")).toEqual({ trips: [], parked: null });
  });
});
