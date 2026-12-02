import { NeedListSchema, realNeeds, type Decision, type Need, type NeedList } from "@founderos/contract";
import type { WaitingPr } from "./adapters/types.js";
import type { Deps } from "./routes/deps.js";

/** The placeholder never goes away silently: when approvals are wired (T-19) this row is replaced by the real ones. */
export const APPROVALS_PLACEHOLDER = {
  id: "approvals-not-connected",
  source: "approvals",
  project: "founderos",
  what: "Approvals not connected yet (T-19)",
  why: "Emails and applications FounderOS wants to send as you are not listed here yet.",
  default: "They stay in Telegram until you approve them there.",
  action: { label: "Approve in Telegram" },
  placeholder: true,
} as const;

function fromDecision(d: Decision): Need {
  const base = { id: d.id, project: d.projectId, why: d.question, askedAt: d.askedAt };
  if (d.kind === "stuck-pr") return { ...base, source: "pr", what: `${d.taskId}: ${d.title.replace(/^PR #\d+ /, "")}`, default: `${d.default}. Until then it does not merge.`, action: { label: "Open PR", ...(d.url ? { url: d.url } : {}), decisionId: d.id } };
  if (d.kind === "login") return { ...base, source: "login", what: d.title, default: d.default, action: { label: "Renew login", decisionId: d.id } };
  return {
    ...base,
    source: "tracker",
    what: d.title,
    default: d.default ? d.default : "No default: it stays blocked until you answer.",
    action: { label: "Answer or take the default", decisionId: d.id },
  };
}

const fromPr = (p: WaitingPr): Need => ({
  id: p.id,
  source: "pr",
  project: p.project,
  what: `PR #${p.number}: ${p.title}`,
  why: "It is ready and nothing merges it by itself: it needs your review and merge.",
  default: "It stays open; nothing merges it.",
  action: { label: "Open PR", url: p.url },
  askedAt: p.openedAt,
});

/** Pure: decisions and open PRs in, one list out. A PR already shown as stuck is not shown twice. */
export function buildNeeds(decisions: readonly Decision[], prs: readonly WaitingPr[], now: number): NeedList {
  const real = [
    ...decisions.filter((d) => d.status === "waiting").map(fromDecision),
    ...prs.filter((p) => !decisions.some((d) => d.id === p.id)).map(fromPr),
  ].sort((a, b) => a.askedAt.localeCompare(b.askedAt));
  const needs = [...real, { ...APPROVALS_PLACEHOLDER, askedAt: new Date(now).toISOString() }];
  return NeedListSchema.parse({ needs, count: realNeeds(needs).length });
}

/** The one list the chip, /api/needs and the waiting command read. Held and snoozed decisions are left out, as in Decide. */
export async function listNeeds({ adapter, decisions }: Deps, now: number = Date.now()): Promise<NeedList> {
  const [list, prs] = await Promise.all([decisions.list(), adapter.listWaitingPrs ? adapter.listWaitingPrs() : Promise.resolve([])]);
  return buildNeeds(list, prs, now);
}
