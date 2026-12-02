import { IdeaCreatedSchema, RoutineStartSchema, type IdeaDraft } from "@founderos/contract";
import { NotImplementedError } from "../adapters/types.js";
import { fine, guard, refuse, type Handler } from "./types.js";

export const fileDraft: Handler<IdeaDraft> = ({ adapter }, draft) =>
  guard(async () => fine(IdeaCreatedSchema.parse(await adapter.createIdea(draft)), 201));

export const buildNow: Handler<{ projectId: string }> = ({ adapter }, { projectId }) =>
  guard(async () => fine(RoutineStartSchema.parse(await adapter.startRoutine(projectId))));

/** Text to a filed card: the same preview the Ask mode shows, then the same create. Needs a project it can name. */
export const fileIdea: Handler<{ text: string; projectId?: string }> = ({ adapter, ...rest }, { text, projectId }) =>
  guard(async () => {
    const draft = await adapter.previewIdea(text);
    if (!projectId && !draft.matched) return refuse(409, `which project? one of ${draft.projects.join(", ")}`);
    return fileDraft({ adapter, ...rest }, { projectId: projectId ?? draft.projectId, type: draft.type, card: draft.card });
  });

export const park: Handler<{ projectId: string; taskId: string }> = ({ adapter }, { projectId, taskId }) =>
  guard(async () => {
    if (!adapter.parkTask) throw new NotImplementedError("this adapter cannot park a task");
    await adapter.parkTask(projectId, taskId);
    return fine({ projectId, taskId, state: "parked" });
  });

export const rerunCi: Handler<{ projectId: string }> = ({ adapter }, { projectId }) =>
  guard(async () => {
    if (!adapter.rerunCi) throw new NotImplementedError("this adapter cannot re-run CI");
    return fine(await adapter.rerunCi(projectId));
  });
