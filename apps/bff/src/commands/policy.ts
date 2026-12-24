import { COMMANDS, type CommandId, type Decision } from "@founderos/contract";

/** Why an act waits for his yes. Everything else the assistant does itself and reports in one line. */
export type AskWhy = "money" | "send" | "irreversible" | "main" | "access" | "personal" | "missing";
export type Verdict = { kind: "act" } | { kind: "ask"; why: AskWhy };

/** What the classifier is told. `prBase` is the PR's base branch for merge-pr; `decision` is the row for a decision command. */
export type PolicyInput = {
  command: CommandId;
  prBase?: string;
  decision?: Pick<Decision, "reason" | "reversible" | "default" | "kind">;
};

const ACT: Verdict = { kind: "act" };
const ask = (why: AskWhy): Verdict => ({ kind: "ask", why });
const PROD = new Set(["main", "master"]);
const BY_REASON: Record<Decision["reason"], AskWhy | undefined> = {
  money: "money",
  send: "send",
  data: "irreversible",
  secret: "access",
  access: "access",
  personal: "personal",
  other: undefined,
};

/**
 * The founder's rule, as code: do anything reversible yourself; ask only for money, a send as him, an irreversible data change,
 * a merge or promotion to main (prod), access he must grant, or a fact about him. Pure, so the test reads every branch.
 */
export function classify({ command, prBase, decision }: PolicyInput): Verdict {
  if (command === "spend") return ask("money");
  if (command === "approve-send") return ask("send");
  if (command === "merge-pr") {
    // A base we could not read is treated as prod: guessing "beta" would merge to main unasked.
    if (!prBase || PROD.has(prBase.trim().toLowerCase())) return ask("main");
    return ACT;
  }
  // done and cant settle a to-do as he says, so they wait for the same yes as a choice on that row.
  if (command === "take-default" || command === "answer" || command === "done" || command === "cant") {
    if (!decision) return ask("missing");
    if (decision.kind === "login") return ask("access");
    if (decision.kind === "stuck-pr" || decision.kind === "fix-questions") return ask("missing");
    const why = BY_REASON[decision.reason];
    if (why) return ask(why);
    if (!decision.reversible) return ask("irreversible");
    if (command === "take-default" && !decision.default.trim()) return ask("missing");
    return ACT;
  }
  // Reads and the reversible tier-1 work: later, park, file-idea, build-now, rerun-ci.
  return COMMANDS[command].tier <= 1 ? ACT : ask("irreversible");
}

/** A decision the assistant can settle itself by taking its default. Used to split "needs you" from "I'll do these". */
export const canTakeDefault = (d: Pick<Decision, "reason" | "reversible" | "default" | "kind">): boolean =>
  classify({ command: "take-default", decision: d }).kind === "act";

/** The spoken half-line for why it waits, after the read-back. */
export const ASK_WORDS: Record<AskWhy, string> = {
  money: "it spends money",
  send: "it is sent as you",
  irreversible: "it can't be undone",
  main: "it goes to main, which is prod",
  access: "it needs access only you can grant",
  personal: "it is about you or your family",
  missing: "I don't have what I need to do it myself",
};
