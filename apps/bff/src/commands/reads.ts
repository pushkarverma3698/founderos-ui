import { BriefSchema, DecisionListSchema, spokenNeeds, type Brief } from "@founderos/contract";
import { withText } from "../brief.js";
import { listNeeds } from "../needs.js";
import { fine, type Handler } from "./types.js";

const DAY_MS = 24 * 60 * 60_000;

export const brief: Handler<{ since?: Date }> = async ({ adapter }, { since }): Promise<ReturnType<typeof fine>> =>
  fine(BriefSchema.parse(withText(await adapter.getBrief(since ?? new Date(Date.now() - DAY_MS)))) satisfies Brief);

export const status: Handler<Record<string, never>> = async ({ adapter, decisions }) => {
  const [projects, list] = await Promise.all([adapter.listProjects(), decisions.list()]);
  const waiting = list.filter((d) => d.status === "waiting").length;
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
  const [{ needs, count }, list] = await Promise.all([listNeeds(deps), deps.decisions.list()]);
  const { decisions: ds } = DecisionListSchema.parse({ decisions: list.filter((d) => d.status === "waiting") });
  return fine({ text: spokenNeeds(needs), count, needs, decisions: ds });
};
