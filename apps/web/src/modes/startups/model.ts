import type { Dossier, Startup } from "@founderos/contract";

export const FILTERS = [
  { id: "todo", label: "To contact" },
  { id: "jobs", label: "Jobs" },
  { id: "clients", label: "Clients" },
  { id: "sent", label: "Sent" },
  { id: "replied", label: "Replied" },
  { id: "skipped", label: "Skipped" },
  { id: "all", label: "All" },
] as const;
export type FilterId = (typeof FILTERS)[number]["id"];

const isSkipped = (s: Startup): boolean => s.outreach === "skipped" || (s.verdict === "skip" && s.outreach === null);

const KEEP: Record<FilterId, (s: Startup) => boolean> = {
  todo: (s) => s.outreach === null && s.verdict !== "skip",
  jobs: (s) => s.verdict === "job_target" && !isSkipped(s),
  clients: (s) => s.verdict === "client_lead" && !isSkipped(s),
  sent: (s) => s.outreach === "sent",
  replied: (s) => s.outreach === "replied",
  skipped: isSkipped,
  all: () => true,
};

export function countOf(startups: readonly Startup[], filter: FilterId): number {
  return startups.filter(KEEP[filter]).length;
}

const names = new Intl.DisplayNames(["en"], { type: "region" });

/** "NL" → "Netherlands". A value that is no country code is shown as it came. */
export function countryName(code: string | null): string {
  if (!code) return "";
  try {
    return names.of(code.toUpperCase()) ?? code;
  } catch {
    // allow-failopen: not a region code, show the raw text
    return code;
  }
}

function haystack(s: Startup): string {
  const d = s.dossier;
  return [s.company, s.what_it_does, s.sector, s.round, s.country, countryName(s.country), d?.builds?.text, ...(d?.roles.map((r) => r.title) ?? []), ...(d?.people.map((p) => p.name) ?? []), ...(d?.facts.map((f) => f.text) ?? [])]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
}

/** A search looks through every startup, whatever the filter, so a name he remembers is always found. Every word must match. */
export function visible(startups: readonly Startup[], filter: FilterId, query: string): Startup[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return startups.filter(KEEP[filter]);
  return startups.filter((s) => {
    const text = haystack(s);
    return words.every((w) => text.includes(w));
  });
}

export function moneyText(s: Startup): string {
  const round = s.round ? s.round.replace(/[-_]/g, " ") : "";
  if (s.amount_millions === null) return round || "amount not published";
  const amount = `${s.currency ?? ""} ${s.amount_millions}M`.trim();
  return round ? `${amount} ${round}` : amount;
}

export function dateText(iso: string): string {
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

/** "EUR 6M seed · Netherlands · 27 Dec" */
export function metaText(s: Startup): string {
  return [moneyText(s), countryName(s.country), dateText(s.announced_at)].filter(Boolean).join(" · ");
}

export function tagOf(s: Startup): { text: string; tone: "accent" | "warm" | "listen" | "none" } {
  if (s.outreach === "replied") return { text: "Replied", tone: "accent" };
  if (s.outreach === "sent") return { text: "Sent", tone: "listen" };
  if (isSkipped(s)) return { text: "Skipped", tone: "none" };
  return s.verdict === "job_target" ? { text: "Job target", tone: "warm" } : { text: "Possible client", tone: "warm" };
}

const count = (n: number, one: string, many: string): string => (n === 0 ? "" : `${n} ${n === 1 ? one : many}`);

/** What the dossier holds, for the list row. */
export function dossierText(d: Dossier): string {
  return [count(d.people.length, "person", "people"), count(d.roles.length, "role for you", "roles for you"), d.draft ? "message ready" : ""].filter(Boolean).join(" · ") || "Researched";
}

const FACT_LABEL: Record<string, string> = { customers: "Customers", traction: "Traction", investors: "Investors", use_of_funds: "What the money is for", tech: "Tech", team_size: "Team size", founded: "Founded", location: "Location" };

/** Facts of one kind under one heading, in the order they came. An unknown kind keeps its own name. */
export function factGroups(d: Dossier): { label: string; facts: Dossier["facts"] }[] {
  const groups = new Map<string, Dossier["facts"]>();
  for (const f of d.facts) groups.set(f.kind, [...(groups.get(f.kind) ?? []), f]);
  return [...groups].map(([kind, facts]) => ({ label: FACT_LABEL[kind] ?? kind.replace(/_/g, " "), facts }));
}

export function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    // allow-failopen: only a label for the link
    return "source";
  }
}

export const isWebUrl = (url: string): boolean => /^https?:\/\//i.test(url);
