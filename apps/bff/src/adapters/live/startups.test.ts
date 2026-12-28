import { describe, expect, it } from "vitest";
import { StartupListSchema, type Startup } from "@founderos/contract";
import { createApp } from "../../app.js";
import { createMockAdapter } from "../mock.js";
import { buildStartups } from "../mock-startups.js";
import { createStartups, STALE_MS } from "./startups.js";

const NOW = Date.parse("2026-12-28T12:00:00.000Z");
const rows = buildStartups(NOW).startups;
/** The row as FounderOS writes it: `outreach_status`, and the stored brief with camelCase names and extra fields. */
const wire = ({ outreach, dossier, ...row }: Startup): object => {
  if (!dossier) return { ...row, outreach_status: outreach, dossier: null };
  const { other_roles, researched_at, ...brief } = dossier;
  return { ...row, outreach_status: outreach, dossier: { v: 2, company: row.company, complete: true, ...brief, otherRoles: other_roles, researchedAt: researched_at } };
};
const file = (over: object = {}): string => JSON.stringify({ version: 1, generated_at: new Date(NOW).toISOString(), startups: rows.map(wire), ...over });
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

  it("reads the row FounderOS's own test writes, an older brief without facts, people or news", async () => {
    const row = {
      id: "id-1", company: "Acme", round: "seed", amount_millions: 4.5, currency: "EUR", country: "NL", sector: "ai", what_it_does: "Widgets", verdict: "job_target", reason: "r",
      announced_at: "2026-12-27T08:00:00Z", article_url: "https://a.example/1", outreach_status: "sent",
      dossier: {
        company: "Acme", kind: "job", website: { text: "https://acme.example", source: "https://a.example/1" }, builds: { text: "Widgets", source: "https://acme.example", quote: "Widgets" },
        roles: [{ title: "Backend", url: "https://job-boards.greenhouse.io/acme/jobs/4567890123" }], otherRoles: 2, need: null, contact: { text: "CTO", source: "https://acme.example" },
        draft: "Hi", researchedAt: "2026-12-28T07:00:00.000Z", complete: true,
      },
    };
    const out = await read(file({ startups: [row] }));
    expect(out.note).toBeUndefined();
    expect(out.startups[0]).toMatchObject({ outreach: "sent", dossier: { other_roles: 2, researched_at: "2026-12-28T07:00:00.000Z", facts: [], people: [], news: [] } });
  });

  it("drops and counts a bad row", async () => {
    const out = await read(file({ startups: [...rows.map(wire), { id: "x", verdict: "maybe" }, { company: "no id" }] }));
    expect(out.startups.map((s) => s.id)).toEqual(rows.map((s) => s.id));
    expect(out.note).toBe("2 startups could not be read.");
  });

  it("a bad link inside a dossier costs that entry, not the startup; a javascript: link never gets through", async () => {
    const first = rows.find((r) => r.dossier);
    if (!first?.dossier) throw new Error("the mock needs a researched row");
    const good = { title: "ok", url: "https://a.example/n" };
    const js = "javascript:alert(1)";
    const row = wire({ ...first, dossier: { ...first.dossier, website: { text: js, source: js }, news: [{ title: "x", url: js }, good], people: [{ name: "N", role: "CTO", source: "/relative", search: js }] } });
    const out = await read(file({ startups: [row] }));
    expect(out.note).toBeUndefined();
    expect(out.startups[0]?.dossier).toMatchObject({ website: null, news: [good], people: [], facts: first.dossier.facts });
    expect(JSON.stringify(out)).not.toContain("javascript:");
  });

  it("says when the list is old", async () => {
    expect((await read(file(), [], NOW + STALE_MS + 1)).note).toMatch(/not refreshed/);
    expect((await read(file(), [], NOW + STALE_MS)).note).toBeUndefined();
  });

  it("does not call a list from the daily digest old the same night", async () => {
    // FounderOS writes the board once a day; 23 hours after the digest is normal.
    expect((await read(file(), [], NOW + 23 * 60 * 60_000)).note).toBeUndefined();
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
