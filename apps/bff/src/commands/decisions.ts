import { DecisionActionResultSchema } from "@founderos/contract";
import type { ActionOutcome } from "../decisions.js";
import { fine, refuse, type Handler, type Out } from "./types.js";

const toOut = (o: ActionOutcome): Out =>
  o.ok ? { ...fine(DecisionActionResultSchema.parse(o.result)), ...(o.replay ? { replay: true as const } : {}) } : refuse(o.status, o.error);

export const takeDefault: Handler<{ decisionId: string; key?: string }> = async ({ decisions }, { decisionId, key }) =>
  toOut(await decisions.act(decisionId, { kind: "default" }, key));
export const later: Handler<{ decisionId: string; key?: string }> = async ({ decisions }, { decisionId, key }) =>
  toOut(await decisions.act(decisionId, { kind: "later" }, key));
export const answer: Handler<{ decisionId: string; text: string; key?: string }> = async ({ decisions }, { decisionId, text, key }) =>
  toOut(await decisions.act(decisionId, { kind: "answer", text }, key));
export const undo: Handler<{ decisionId: string }> = async ({ decisions }, { decisionId }) => toOut(decisions.undo(decisionId));
export const done: Handler<{ decisionId: string; key?: string }> = async ({ decisions }, { decisionId, key }) =>
  toOut(await decisions.act(decisionId, { kind: "done" }, key));
export const cant: Handler<{ decisionId: string; text?: string; key?: string }> = async ({ decisions }, { decisionId, text, key }) =>
  toOut(await decisions.act(decisionId, { kind: "cant", ...(text ? { text } : {}) }, key));
