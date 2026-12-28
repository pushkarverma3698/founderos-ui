import { describe, expect, it } from "vitest";
import type { Startup } from "@founderos/contract";
import { countOf, countryName, dossierText, factGroups, metaText, moneyText, tagOf, visible } from "./model.js";

const base: Startup = {
  id: "1", company: "Tidewater", round: "series-a", amount_millions: 6, currency: "EUR", country: "NL", sector: "ai", what_it_does: "harbour robots",
  verdict: "job_target", reason: "r", announced_at: "2026-12-27T08:00:00.000Z", article_url: "https://news.example.invalid/a", outreach: null, dossier: null,
};
const list: Startup[] = [
  base,
  { ...base, id: "2", company: "Ledgerleaf", verdict: "client_lead", country: "US", outreach: "sent" },
  { ...base, id: "3", company: "Quietgrid", verdict: "skip", country: null, what_it_does: null },
  { ...base, id: "4", company: "Looked Up", verdict: "skip", outreach: "replied" },
  { ...base, id: "5", company: "Passed On", outreach: "skipped" },
];
const ids = (rows: Startup[]) => rows.map((s) => s.id).join();

describe("startup filters", () => {
  it("each filter keeps its own rows", () => {
    expect(ids(visible(list, "todo", ""))).toBe("1");
    expect(ids(visible(list, "jobs", ""))).toBe("1");
    expect(ids(visible(list, "clients", ""))).toBe("2");
    expect(ids(visible(list, "sent", ""))).toBe("2");
    expect(ids(visible(list, "replied", ""))).toBe("4");
    expect(ids(visible(list, "skipped", ""))).toBe("3,5");
    expect(countOf(list, "all")).toBe(5);
  });

  it("a search looks past the filter, matches every word and knows country names", () => {
    expect(ids(visible(list, "todo", "ledger"))).toBe("2");
    expect(ids(visible(list, "todo", "netherlands tidewater"))).toBe("1");
    expect(ids(visible(list, "todo", "netherlands ledgerleaf"))).toBe("");
  });
});

describe("startup text", () => {
  it("formats money, country and date, and leaves out what is unknown", () => {
    expect(metaText(base)).toBe("EUR 6M series a · Netherlands · 27 Dec");
    expect(moneyText({ ...base, amount_millions: null, round: null })).toBe("amount not published");
    expect(countryName("not a code")).toBe("not a code");
  });

  it("tags what he did before what the scoring said", () => {
    expect(list.map((s) => tagOf(s).text)).toEqual(["Job target", "Sent", "Skipped", "Replied", "Skipped"]);
  });

  it("groups facts by kind and keeps an unknown kind", () => {
    const f = (kind: string, text: string) => ({ kind, text, source: "https://a.example.invalid" });
    const d = { kind: "job" as const, website: null, builds: null, need: null, contact: null, roles: [], other_roles: 0, people: [], news: [], draft: null, researched_at: base.announced_at, facts: [f("tech", "a"), f("new_kind", "b"), f("tech", "c")] };
    expect(factGroups(d).map((g) => [g.label, g.facts.length])).toEqual([["Tech", 2], ["new kind", 1]]);
    expect(dossierText(d)).toBe("Researched");
    expect(dossierText({ ...d, draft: "Hi", people: [{ name: "A", role: "CEO", source: "https://a.example.invalid", search: "https://a.example.invalid" }] })).toBe("1 person · message ready");
  });
});
