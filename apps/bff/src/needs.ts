import { NeedListSchema, realNeeds, type AutoResult, type Decision, type Need, type NeedList } from "@founderos/contract";
import type { WaitingPr } from "./adapters/types.js";
import { canTakeDefault } from "./commands/policy.js";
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
  if (d.kind === "todo") return { ...base, source: "tracker", what: d.title, default: d.default || "Nothing happens until you do it.", action: { label: "Do it, then tap I did it", decisionId: d.id } };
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

const toAuto = (d: Decision): Need => ({ ...fromDecision(d), default: `I'll take the default: ${d.default}.` });
const isAuto = (d: Decision): boolean => (d.kind ?? "tracker") === "tracker" && canTakeDefault(d);

/**
 * Pure: decisions and open PRs in, one list out. A PR already shown as stuck is not shown twice.
 * A waiting decision the policy lets the assistant settle (reversible, nothing on his list, has a default) goes to `auto`.
 * Open PRs stay in `needs`: the list does not carry their base or CI, so they are not known to be safe to merge.
 */
export function buildNeeds(decisions: readonly Decision[], prs: readonly WaitingPr[], now: number): NeedList {
  const waiting = decisions.filter((d) => d.status === "waiting");
  const auto = waiting.filter(isAuto).map(toAuto).sort((a, b) => a.askedAt.localeCompare(b.askedAt));
  const real = [
    ...waiting.filter((d) => !isAuto(d)).map(fromDecision),
    ...prs.filter((p) => !decisions.some((d) => d.id === p.id)).map(fromPr),
  ].sort((a, b) => a.askedAt.localeCompare(b.askedAt));
  const needs = [...real, { ...APPROVALS_PLACEHOLDER, askedAt: new Date(now).toISOString() }];
  return NeedListSchema.parse({ needs, count: realNeeds(needs).length, auto });
}

/** The one list the chip, /api/needs and the waiting command read. Held and snoozed decisions are left out, as in Decide. */
export async function listNeeds({ adapter, decisions }: Deps, now: number = Date.now()): Promise<NeedList> {
  const [list, prs] = await Promise.all([decisions.list(), adapter.listWaitingPrs ? adapter.listWaitingPrs() : Promise.resolve([])]);
  return buildNeeds(list, prs, now);
}

/** Takes the default on each id that is auto right now (held, so Decide's undo still works). Anything else is skipped, never acted on. */
export async function takeAuto(deps: Deps, ids: readonly string[]): Promise<AutoResult> {
  const auto = new Set((await listNeeds(deps)).auto.map((n) => n.id));
  const done: string[] = [];
  const skipped: string[] = [];
  for (const id of new Set(ids)) {
    if (!auto.has(id)) {
      skipped.push(id);
      continue;
    }
    const out = await deps.decisions.act(id, { kind: "default" });
    (out.ok ? done : skipped).push(id);
  }
  return { done, skipped };
}
