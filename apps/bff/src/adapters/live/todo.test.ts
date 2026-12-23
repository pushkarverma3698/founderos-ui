import { describe, expect, it } from "vitest";
import { isTodo, linkOf, redact, stepsOf, todoFields, whereOf } from "./todo.js";
import { toDecision } from "./decisions.js";

describe("T-53 to-do classification", () => {
  it("an instruction is a to-do, a question is not", () => {
    expect(isTodo("Add a new Apify token. Put it in ~/.config/jobs/apify.env.", "")).toBe(true);
    expect(isTodo("Turn on the Mac and keep it awake.", "")).toBe(true);
    expect(isTodo("Delete the main branch?", "")).toBe(false);
    expect(isTodo("Which plan should it use?", "")).toBe(false);
  });
  it("an explicit kind=todo marker wins, in the blocker or the notes", () => {
    expect(isTodo("kind=todo Which of these?", "")).toBe(true);
    expect(isTodo("Which of these?", "Why: x\nkind=todo")).toBe(true);
  });
  it("steps are sentences, at most 5", () => {
    expect(stepsOf("Open the page. Click New. Copy the value.")).toEqual(["Open the page.", "Click New.", "Copy the value."]);
    const s = stepsOf("One. Two. Three. Four. Five. Six. Seven.");
    expect(s).toHaveLength(5);
    expect(s[4]).toBe("Five. Six. Seven.");
  });
  it("takes the first link and drops trailing punctuation; none is fine", () => {
    expect(linkOf("Go to https://example.invalid/keys/new. Then https://other.invalid")).toBe("https://example.invalid/keys/new");
    expect(linkOf("No link here")).toBeUndefined();
  });
  it("names where a key goes", () => {
    expect(whereOf("Put it in ~/.config/jobs/apify.env as APIFY_TOKEN.")).toBe("~/.config/jobs/apify.env");
    expect(whereOf("Run `tracker unblock T-9` after.")).toBe("tracker unblock T-9");
    expect(whereOf("Open https://example.invalid/a/b and click.")).toBeUndefined();
  });
  it("never carries a token-shaped value", () => {
    const secret = "sk-abcdefghijklmnopqrstuvwxyz0123456789";
    expect(redact(`Use ${secret} here`)).not.toContain(secret);
    const f = todoFields(`Put the key ${secret} in ~/.config/x/y.env. Done.`);
    expect(JSON.stringify(f)).not.toContain(secret);
    expect(redact("See https://example.invalid/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa")).toContain("aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa");
  });
  it("toDecision builds a todo row with steps, link and where", () => {
    const row = { task: "T-9", title: "New token", status: "Blocked", asked: "2026-12-05T08:00Z", reversible: "yes", default: "", notes: "", blocker: "needs founder: Make a token at https://example.invalid/tokens. Put it in ~/.config/jobs/apify.env." };
    const d = toDecision("jobs", row, Date.parse("2026-12-07T00:00:00Z"));
    expect(d).toMatchObject({ kind: "todo", url: "https://example.invalid/tokens", where: "~/.config/jobs/apify.env" });
    expect(d?.steps).toHaveLength(2);
  });
});
