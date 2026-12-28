import type { Startup, StartupList } from "@founderos/contract";

const DAY = 24 * 60 * 60_000;
const page = (host: string, path = ""): string => `https://${host}.example.invalid/${path}`;

/** Invented companies and people. */
export function buildStartups(now: number): StartupList {
  const at = (days: number): string => new Date(now - days * DAY).toISOString();
  const base = { currency: "EUR", sector: "ai", outreach: null, dossier: null } as const;
  const startups: Startup[] = [
    {
      ...base, id: "s-1", company: "Tidewater Robotics", round: "seed", amount_millions: 6, country: "NL", what_it_does: "robots that inspect harbour walls", verdict: "job_target",
      reason: "Dutch AI company at seed stage.", announced_at: at(1), article_url: page("news", "tidewater"),
      dossier: {
        kind: "job", website: { text: "tidewater.example.invalid", source: page("tidewater") }, builds: { text: "Robots that inspect harbour walls and write the repair report.", source: page("tidewater") },
        need: { text: "We are doubling the software team this year.", source: page("tidewater", "blog") }, contact: { text: "Head of Engineering", source: page("tidewater", "team") },
        roles: [{ title: "Senior Backend Engineer", url: page("tidewater", "jobs/1"), location: "Rotterdam" }, { title: "Applied AI Engineer", url: page("tidewater", "jobs/2") }], other_roles: 3,
        facts: [
          { kind: "customers", text: "Two ports already use it every week.", source: page("tidewater", "customers") },
          { kind: "investors", text: "The round was led by Mock Capital.", source: page("news", "tidewater") },
          { kind: "tech", text: "The stack is Python, Rust and ROS.", source: page("tidewater", "jobs/1") },
        ],
        people: [{ name: "Ada Mockman", role: "Co-founder and CEO", source: page("tidewater", "team"), search: page("search", "ada") }],
        news: [{ title: "Tidewater Robotics raises 6M", url: page("news", "tidewater") }],
        draft: "Hi Ada, I read that two ports use your inspection robots every week. I build backend and AI systems and would like to help with the software team you are growing.", researched_at: at(0),
      },
    },
    { ...base, id: "s-2", company: "Ledgerleaf", round: "pre-seed", amount_millions: 1.2, currency: "USD", country: "US", what_it_does: "bookkeeping for small farms", verdict: "client_lead", reason: "Early enough to need a software partner.", announced_at: at(2), article_url: page("news", "ledgerleaf"), outreach: "sent" },
    { ...base, id: "s-3", company: "Quietgrid", round: "series-a", amount_millions: null, currency: null, country: null, sector: "software", what_it_does: null, verdict: "skip", reason: "Not AI and too large for a client.", announced_at: at(4), article_url: page("news", "quietgrid") },
  ];
  return { generatedAt: new Date(now).toISOString(), startups };
}
