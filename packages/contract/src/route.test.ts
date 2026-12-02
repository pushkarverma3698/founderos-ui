import { describe, expect, it } from "vitest";
import { routeSaid } from "./route.js";

describe("routeSaid", () => {
  it("runs a fixed read command as today", () => {
    expect(routeSaid("brief me")).toEqual({ kind: "command", id: "brief", args: {} });
    expect(routeSaid("What's waiting?")).toEqual({ kind: "command", id: "waiting", args: {} });
    expect(routeSaid("how is it going")).toEqual({ kind: "command", id: "status", args: {} });
  });

  it("sends idea prefixes to the idea flow with the text after the prefix", () => {
    expect(routeSaid("idea: a dark mode for the brief")).toEqual({ kind: "idea", text: "a dark mode for the brief" });
    expect(routeSaid("Add task fix the login redirect")).toEqual({ kind: "idea", text: "fix the login redirect" });
    expect(routeSaid("add a task: ship it")).toEqual({ kind: "idea", text: "ship it" });
    expect(routeSaid("later: look at the pricing page")).toEqual({ kind: "idea", text: "look at the pricing page" });
  });

  it("sends everything else to ask", () => {
    expect(routeSaid("where are we on bachelor house")).toEqual({ kind: "ask" });
    expect(routeSaid("is CI green on lantern?")).toEqual({ kind: "ask" });
    expect(routeSaid("ideas for dinner")).toEqual({ kind: "ask" });
    expect(routeSaid("idea:")).toEqual({ kind: "ask" });
  });

  it("only runs a decision command when a decision is in hand", () => {
    expect(routeSaid("yes")).toEqual({ kind: "ask" });
    expect(routeSaid("later")).toEqual({ kind: "ask" });
    expect(routeSaid("yes", { decisionId: "d1" })).toEqual({ kind: "command", id: "take-default", args: { decisionId: "d1" } });
    expect(routeSaid("answer use postgres", { decisionId: "d1" })).toEqual({ kind: "command", id: "answer", args: { text: "use postgres", decisionId: "d1" } });
  });
});
