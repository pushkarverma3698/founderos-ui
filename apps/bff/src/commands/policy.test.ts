import { describe, expect, it } from "vitest";
import { COMMAND_IDS } from "@founderos/contract";
import { canTakeDefault, classify } from "./policy.js";

const row = (o: Partial<{ reason: "money" | "secret" | "send" | "personal" | "data" | "access" | "other"; reversible: boolean; default: string; kind: "tracker" | "stuck-pr" | "login" | "todo" }> = {}) => ({
  reason: "other" as const,
  reversible: true,
  default: "Hosted plan",
  ...o,
});

describe("classify: act on reversible work, ask only for the founder's list", () => {
  it("money and sends always ask", () => {
    expect(classify({ command: "spend" })).toEqual({ kind: "ask", why: "money" });
    expect(classify({ command: "approve-send" })).toEqual({ kind: "ask", why: "send" });
  });

  it("a merge to beta (or any non-prod base) acts; to main, master or an unknown base it asks", () => {
    expect(classify({ command: "merge-pr", prBase: "beta" })).toEqual({ kind: "act" });
    expect(classify({ command: "merge-pr", prBase: "feat/x" })).toEqual({ kind: "act" });
    expect(classify({ command: "merge-pr", prBase: "main" })).toEqual({ kind: "ask", why: "main" });
    expect(classify({ command: "merge-pr", prBase: " Master " })).toEqual({ kind: "ask", why: "main" });
    expect(classify({ command: "merge-pr" })).toEqual({ kind: "ask", why: "main" });
  });

  it("reads and reversible work act", () => {
    for (const command of ["brief", "status", "waiting", "release", "later", "park", "file-idea", "build-now", "rerun-ci"] as const) {
      expect(classify({ command })).toEqual({ kind: "act" });
    }
  });

  it("I did it and Can't on a to-do wait for his yes like a choice does (T-78)", () => {
    for (const command of ["done", "cant"] as const) {
      expect(classify({ command })).toEqual({ kind: "ask", why: "missing" });
      expect(classify({ command, decision: row({ kind: "todo", reason: "money" }) })).toEqual({ kind: "ask", why: "money" });
      expect(classify({ command, decision: row({ kind: "todo", reason: "send" }) })).toEqual({ kind: "ask", why: "send" });
      expect(classify({ command, decision: row({ kind: "todo", default: "" }) })).toEqual({ kind: "act" });
    }
  });

  it("a decision acts only when it is reversible, about nothing on the list, and (for a default) has one", () => {
    expect(classify({ command: "take-default", decision: row() })).toEqual({ kind: "act" });
    expect(classify({ command: "answer", decision: row({ default: "" }) })).toEqual({ kind: "act" });
    expect(classify({ command: "take-default", decision: row({ default: " " }) })).toEqual({ kind: "ask", why: "missing" });
    expect(classify({ command: "take-default", decision: row({ reversible: false }) })).toEqual({ kind: "ask", why: "irreversible" });
    expect(classify({ command: "take-default", decision: row({ reason: "money" }) })).toEqual({ kind: "ask", why: "money" });
    expect(classify({ command: "take-default", decision: row({ reason: "send" }) })).toEqual({ kind: "ask", why: "send" });
    expect(classify({ command: "take-default", decision: row({ reason: "data" }) })).toEqual({ kind: "ask", why: "irreversible" });
    expect(classify({ command: "take-default", decision: row({ reason: "secret" }) })).toEqual({ kind: "ask", why: "access" });
    expect(classify({ command: "take-default", decision: row({ reason: "access" }) })).toEqual({ kind: "ask", why: "access" });
    expect(classify({ command: "take-default", decision: row({ reason: "personal" }) })).toEqual({ kind: "ask", why: "personal" });
    expect(classify({ command: "take-default", decision: row({ kind: "login" }) })).toEqual({ kind: "ask", why: "access" });
    expect(classify({ command: "take-default", decision: row({ kind: "stuck-pr" }) })).toEqual({ kind: "ask", why: "missing" });
    expect(classify({ command: "take-default" })).toEqual({ kind: "ask", why: "missing" });
  });

  it("covers every command in the registry", () => {
    for (const command of COMMAND_IDS) expect(["act", "ask"]).toContain(classify({ command, prBase: "beta", decision: row() }).kind);
  });

  it("canTakeDefault is the same rule", () => {
    expect(canTakeDefault(row())).toBe(true);
    expect(canTakeDefault(row({ reason: "money" }))).toBe(false);
    expect(canTakeDefault(row({ kind: "tracker" }))).toBe(true);
  });
});
