import { BriefSchema, DecisionListSchema, releaseText, spokenNeeds, type Brief } from "@founderos/contract";
import { withText } from "../brief.js";
import { listNeeds } from "../needs.js";
import { fine, type Handler } from "./types.js";

const DAY_MS = 24 * 60 * 60_000;

export const brief: Handler<{ since?: Date }> = async ({ adapter }, { since }): Promise<ReturnType<typeof fine>> =>
  fine(BriefSchema.parse(withText(await adapter.getBrief(since ?? new Date(Date.now() - DAY_MS)))) satisfies Brief);

export const status: Handler<Record<string, never>> = async (deps) => {
  const [projects, { count: waiting }] = await Promise.all([deps.adapter.listProjects(), listNeeds(deps)]);
  const red = projects.filter((p) => p.ciState === "red").map((p) => p.name);
  const text = `${waiting} waiting for you. ${red.length ? `CI is red on ${red.join(", ")}.` : "CI is green everywhere."}`;
  return fine({
    text,
    waiting,
    projects: projects.map((p) => ({ id: p.id, name: p.name, ciState: p.ciState, decisionsWaiting: p.decisionsWaiting, lastRunAt: p.lastRunAt })),
  });
};

/** The needs list is the answer; `decisions` stays for the callers that answer a card by id. The spoken text is the count and the top 3. */
export const waiting: Handler<Record<string, never>> = async (deps) => {
  const [{ needs, count, auto }, list] = await Promise.all([listNeeds(deps), deps.decisions.list()]);
  const { decisions: ds } = DecisionListSchema.parse({ decisions: list.filter((d) => d.status === "waiting") });
  // Only real decisions are counted. The reversible rest is done from Decide as one batch he can hold, so it is only mentioned here.
  const more = auto.length ? ` ${auto.length} more I'll do myself when you open Decide.` : "";
  return fine({ text: `${spokenNeeds(needs)}${more}`, count, needs, auto, decisions: ds });
};

/** "Is it promoted?": one line per project with a beta branch, the same text on screen and spoken. */
export const release: Handler<Record<string, never>> = async (deps) => {
  const withRelease = (await deps.adapter.listProjects()).filter((p) => p.release);
  const releases = withRelease.map((p) => ({ projectId: p.id, name: p.name, release: p.release, line: releaseText(p.release!) }));
  const text = releases.length === 0 ? "No project has a beta branch." : releases.map((r) => `${r.name}: ${r.line}`).join(". ");
  return fine({ text, releases });
};
