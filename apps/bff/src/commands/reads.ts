import { BriefSchema, DecisionListSchema, type Brief } from "@founderos/contract";
import { withText } from "../brief.js";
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

export const waiting: Handler<Record<string, never>> = async ({ decisions }) => {
  const list = (await decisions.list()).filter((d) => d.status === "waiting");
  const { decisions: ds } = DecisionListSchema.parse({ decisions: list });
  return fine({ text: ds.length ? `${ds.length} waiting.` : "Nothing is waiting.", decisions: ds });
};
