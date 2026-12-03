import { describe, expect, it } from "vitest";
import { createApp } from "./app.js";
import { createMockAdapter } from "./adapters/mock.js";
import { createLiveAdapter } from "./adapters/live/index.js";
import type { Exec } from "./adapters/live/exec.js";
import { InvalidInputError } from "./adapters/types.js";
import { buildPrompt, REPLY_JSON_SCHEMA } from "./ask/flags.js";
import type { AskFn } from "./ask/types.js";

type Reply = { text: string; card?: { cardId: string; card: { summary: string } } };
const ask = async (app: ReturnType<typeof createApp>, text: string, pending?: string, login = "") =>
  (await (
    await app.request("/api/ask", { method: "POST", headers: { "content-type": "application/json", "Tailscale-User-Login": login }, body: JSON.stringify({ text, pending }) })
  ).json()) as Reply;

describe("approve by voice (risky acts: a merge to main)", () => {
  it("reads the merge back, then a spoken yes merges it once", async () => {
    const app = createApp(createMockAdapter());
    const first = await ask(app, "promote lantern");
    expect(first.text).toContain("Yes?");
    const id = first.card!.cardId;
    const yes = await ask(app, "yes", id);
    expect(yes.text).toMatch(/^Merged PR 44 on lantern/);
    expect(yes.card).toBeUndefined();
    // Single use: the same card again is not waiting any more, so "yes" is just talk.
    expect((await ask(app, "yes", id)).text).not.toMatch(/Merged/);
  });

  it("a no drops the card; a yes after it merges nothing", async () => {
    const app = createApp(createMockAdapter());
    const id = (await ask(app, "promote lantern")).card!.cardId;
    expect((await ask(app, "no", id)).text).toContain("won't");
    expect((await ask(app, "yes", id)).text).not.toMatch(/Merged/);
  });

  it("an unrelated line keeps the card waiting", async () => {
    const app = createApp(createMockAdapter());
    const id = (await ask(app, "promote lantern")).card!.cardId;
    const aside = await ask(app, "how is lantern", id);
    expect(aside.card?.cardId).toBe(id);
    expect((await ask(app, "yes", id)).text).toMatch(/^Merged/);
  });

  it("someone else's card is never run by my yes", async () => {
    const app = createApp(createMockAdapter());
    const id = (await ask(app, "promote lantern", undefined, "a@example.com")).card!.cardId;
    expect((await ask(app, "yes", id, "b@example.com")).text).not.toMatch(/Merged/);
  });

  it("a failed merge is spoken, not a 500", async () => {
    const adapter = createMockAdapter();
    adapter.mergePr = async () => {
      throw new InvalidInputError("CI is red on PR 44, so I did not merge it");
    };
    const app = createApp(adapter);
    const id = (await ask(app, "promote lantern")).card!.cardId;
    expect((await ask(app, "yes", id)).text).toBe("That didn't go through: CI is red on PR 44, so I did not merge it.");
  });

  it("a card that cannot be made says why, so he hears the real reason", async () => {
    const fake: AskFn = async () => ({ say: "Merge PR 9 on nowhere. Yes?", confirm: { commandId: "merge-pr", args: { projectId: "nowhere", pr: 9 }, summary: "Merge PR 9" } });
    const adapter = createMockAdapter();
    delete adapter.prInfo; // base unknown: treated as main, so it goes to the card path
    adapter.prHead = async () => {
      throw new InvalidInputError("unknown project nowhere");
    };
    const reply = await ask(createApp(adapter, undefined, { ask: fake }), "merge it");
    expect(reply.card).toBeUndefined();
    expect(reply.text).toBe("I couldn't set that up as a confirmation: unknown project nowhere. Nothing will run on a yes.");
  });

  it("Claude hears what is waiting, and the yes comes from Claude, not a phrase match", async () => {
    const seen: (string | undefined)[] = [];
    const fake: AskFn = async ({ text, waitingOn }) => {
      seen.push(waitingOn);
      return text === "merge" ? { say: "Merge PR 44?", confirm: { commandId: "merge-pr", args: { projectId: "lantern", pr: 44 }, summary: "Merge PR 44 on lantern" } } : { say: "ok", answer: "yes" };
    };
    const app = createApp(createMockAdapter(), undefined, { ask: fake });
    const id = (await ask(app, "merge")).card!.cardId;
    expect((await ask(app, "go on then", id)).text).toMatch(/^Merged/);
    expect(seen).toEqual([undefined, expect.stringContaining("Merge PR 44 on lantern")]);
    expect(buildPrompt("go on", [], "Merge PR 41 on lantern")).toContain("Waiting for his yes or no: Merge PR 41 on lantern");
    expect(JSON.parse(REPLY_JSON_SCHEMA).properties.answer.enum).toEqual(["yes", "no"]);
  });
});

describe("live merge", () => {
  const projects = JSON.stringify([{ project: "lantern", code_repo: "example-org/lantern", base: "beta" }]);
  const live = (conclusion: string) => {
    const calls: string[][] = [];
    const exec: Exec = async (file, args) => {
      calls.push([file, ...args]);
      const key = [file, ...args.filter((a) => a !== "-i")].join(" "); // the gh client adds -i to read headers
      if (key === "tracker projects --json") return projects;
      if (key === "gh api repos/example-org/lantern/pulls/41") return JSON.stringify({ head: { sha: "abc123" }, base: { ref: "beta" }, merge_commit_sha: "def456" });
      if (key.startsWith("gh api repos/example-org/lantern/commits/abc123/check-runs")) return JSON.stringify({ check_runs: [{ status: "completed", conclusion }] });
      if (key.startsWith("gh pr merge")) return "";
      throw new Error(`unexpected ${key}`);
    };
    return { adapter: createLiveAdapter({ exec }), calls };
  };

  it("merges with a merge commit at the pinned head when CI is green", async () => {
    const { adapter, calls } = live("success");
    expect(await adapter.prHead!("lantern", 41)).toBe("abc123");
    expect(await adapter.mergePr!("lantern", 41, "abc123")).toEqual({ merged: true, sha: "def456" });
    expect(calls).toContainEqual(["gh", "pr", "merge", "41", "-R", "example-org/lantern", "--merge", "--match-head-commit", "abc123"]);
  });

  it("reads the PR's head and base, so the policy can tell beta from main", async () => {
    const { adapter } = live("success");
    expect(await adapter.prInfo!("lantern", 41)).toEqual({ headSha: "abc123", base: "beta" });
    await expect(adapter.prInfo!("nope", 41)).rejects.toThrow();
  });

  it("finds the project by its repo too, as Claude says it: owner/repo, repo, any case", async () => {
    const { adapter } = live("success");
    for (const name of ["example-org/lantern", "Lantern", "EXAMPLE-ORG/LANTERN"]) expect(await adapter.prHead!(name, 41)).toBe("abc123");
    expect(await adapter.mergePr!("example-org/lantern", 41, "abc123")).toEqual({ merged: true, sha: "def456" });
  });

  it("refuses on red CI and an unknown project, and never calls merge", async () => {
    const { adapter, calls } = live("failure");
    await expect(adapter.mergePr!("lantern", 41, "abc123")).rejects.toThrow("CI is red on PR 41");
    await expect(adapter.mergePr!("nope", 41, "abc123")).rejects.toThrow("unknown project nope");
    expect(calls.some((c) => c[1] === "pr" && c[2] === "merge")).toBe(false);
  });
});
