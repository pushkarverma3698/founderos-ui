import { describe, expect, it } from "vitest";
import { StartupListSchema } from "@founderos/contract";
import { createApp } from "../../app.js";
import { createMockAdapter } from "../mock.js";
import { buildStartups } from "../mock-startups.js";
import { createStartups, STALE_MS } from "./startups.js";

const NOW = Date.parse("2026-12-28T12:00:00.000Z");
const rows = buildStartups(NOW).startups;
const file = (over: object = {}): string => JSON.stringify({ version: 1, generated_at: new Date(NOW).toISOString(), startups: rows, ...over });
const read = (text: string | Error, logs: string[] = [], now = NOW) =>
  createStartups(async () => { if (text instanceof Error) throw text; return text; }, (_k, m) => void logs.push(m), () => now, "/x/board.json")();

describe("startups board file", () => {
  it("returns every row with its dossier and no note", async () => {
    const out = await read(file());
    expect(out).toEqual({ generatedAt: new Date(NOW).toISOString(), startups: rows });
  });

  it("a missing file, broken JSON and an unknown version are an empty list that says why", async () => {
    const logs: string[] = [];
    expect((await read(new Error("ENOENT"), logs)).note).toMatch(/not written/);
    expect((await read("{", logs)).note).toMatch(/could not be read/);
    expect((await read(file({ version: 2 }), logs)).startups).toEqual([]);
    expect(logs).toHaveLength(3);
  });

  it("drops and counts a bad row, and a javascript: link counts as bad", async () => {
    const evil = { ...rows[0], id: "evil", dossier: { ...rows[0]?.dossier, news: [{ title: "x", url: "javascript:alert(1)" }] } };
    const out = await read(file({ startups: [...rows, evil, { company: "no id" }] }));
    expect(out.startups.map((s) => s.id)).toEqual(rows.map((s) => s.id));
    expect(out.note).toBe("2 startups could not be read.");
  });

  it("says when the list is old", async () => {
    expect((await read(file(), [], NOW + STALE_MS + 1)).note).toMatch(/not refreshed/);
    expect((await read(file(), [], NOW + STALE_MS)).note).toBeUndefined();
  });
});

describe("GET /api/startups", () => {
  it("serves the list", async () => {
    const res = await createApp(createMockAdapter()).request("/api/startups", { headers: { "Tailscale-User-Login": "a@example.test" } });
    expect(res.status).toBe(200);
    expect(StartupListSchema.parse(await res.json()).startups).toHaveLength(rows.length);
  });

  it("answers 501 when the adapter has no startups", async () => {
    const bare = { ...createMockAdapter(), listStartups: undefined };
    const res = await createApp(bare).request("/api/startups", { headers: { "Tailscale-User-Login": "a@example.test" } });
    expect(res.status).toBe(501);
  });
});
