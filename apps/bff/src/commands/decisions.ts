import { DecisionActionResultSchema } from "@founderos/contract";
import type { ActionOutcome } from "../decisions.js";
import { fine, refuse, type Handler, type Out } from "./types.js";

const toOut = (o: ActionOutcome): Out => (o.ok ? fine(DecisionActionResultSchema.parse(o.result)) : refuse(o.status, o.error));

export const takeDefault: Handler<{ decisionId: string }> = async ({ decisions }, { decisionId }) =>
  toOut(await decisions.act(decisionId, { kind: "default" }));
export const later: Handler<{ decisionId: string }> = async ({ decisions }, { decisionId }) =>
  toOut(await decisions.act(decisionId, { kind: "later" }));
export const answer: Handler<{ decisionId: string; text: string }> = async ({ decisions }, { decisionId, text }) =>
  toOut(await decisions.act(decisionId, { kind: "answer", text }));
export const undo: Handler<{ decisionId: string }> = async ({ decisions }, { decisionId }) => toOut(decisions.undo(decisionId));
