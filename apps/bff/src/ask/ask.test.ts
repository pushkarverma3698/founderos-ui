import { describe, expect, it, vi } from "vitest";
import { createApp } from "../app.js";
import { createMockAdapter } from "../adapters/mock.js";
import type { Exec } from "../adapters/live/exec.js";
import { claudeBin, createClaudeAsk, FAILED, STARTED, TOO_SLOW, type Launch, type Notify } from "./claude.js";
import { ALLOWED_TOOLS, buildPrompt, claudeArgs, DISALLOWED_TOOLS } from "./flags.js";
import { limitSentences, parseEnvelope } from "./reply.js";

const envelope = (reply: unknown) => JSON.stringify({ type: "result", is_error: false, result: JSON.stringify(reply) });
const post = (app: ReturnType<typeof createApp>, body: unknown) =>
  app.request("/api/ask", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

describe("claude flags", () => {
  it("allow no merge, push, send, delete or settings tool", () => {
    const all = ALLOWED_TOOLS.join(" ").toLowerCase();
    for (const bad of ["merge", "push", "send", "rm", "delete", "sudo", "systemctl", "ssh", "gmail", "write", "edit", "gh api", "claude"]) expect(all).not.toContain(bad);
    const bash = ALLOWED_TOOLS.filter((t) => t.startsWith("Bash("));
    expect(bash.every((t) => /^Bash\((tracker (show|list|needs|next|projects|add|note)|gh (pr|run|issue) (list|view)|gh pr checks|gh search prs):\*\)$/.test(t))).toBe(true);
  });
  it("deny merge, push, send and shell escapes, and the deny list reaches the argv", () => {
    const deny = DISALLOWED_TOOLS.join(" ");
    for (const must of ["pr merge", "git push", "gmail_search", "call_connected_tool", "rm:", "Write", "Edit"]) expect(deny).toContain(must);
    const args = claudeArgs("hi");
    expect(args.slice(args.indexOf("--disallowedTools") + 1, args.indexOf("--append-system-prompt"))).toEqual([...DISALLOWED_TOOLS]);
    expect(args[args.indexOf("--tools") + 1]).toBe("Bash");
    expect(args.slice(-2)).toEqual(["--", "hi"]);
  });
  it("keeps the last 6 turns in the prompt", () => {
    const turns = Array.from({ length: 8 }, (_, i) => ({ role: i % 2 ? ("assistant" as const) : ("user" as const), text: `t${i}` }));
    const p = buildPrompt("now", turns);
    expect(p).not.toContain("t1\n");
    expect(p).toContain("Founder: t2");
    expect(p.endsWith("Founder: now")).toBe(true);
  });
});

describe("reply parsing", () => {
  it("limits to 3 sentences", () => expect(limitSentences("One. Two! Three? Four.")).toBe("One. Two! Three?"));
  it("reads structured JSON in result, structured_output, or plain text", () => {
    expect(parseEnvelope(envelope({ say: "Hi." }))).toEqual({ say: "Hi." });
    expect(parseEnvelope(JSON.stringify({ structured_output: { say: "Yo." } }))).toEqual({ say: "Yo." });
    expect(parseEnvelope(JSON.stringify({ result: "Plain words." }))).toEqual({ say: "Plain words." });
    expect(parseEnvelope(JSON.stringify({ is_error: true, result: "x" }))).toBeUndefined();
  });
});

describe("claudeBin", () => {
  it("prefers CLAUDE_BIN, then ~/.local/bin/claude when it exists, then PATH", () => {
    expect(claudeBin({ CLAUDE_BIN: "/x/claude", HOME: "/h" }, () => true)).toBe("/x/claude");
    expect(claudeBin({ HOME: "/h" }, (p) => p === "/h/.local/bin/claude")).toBe("/h/.local/bin/claude");
    expect(claudeBin({ HOME: "/h" }, () => false)).toBe("claude");
    expect(claudeBin({}, () => true)).toBe("claude");
  });
  it("runs the resolved binary, not a bare claude", async () => {
    const exec = vi.fn<Exec>(async () => envelope({ say: "Hi." }));
    const ask = createClaudeAsk({ exec, launch: vi.fn(), notify: vi.fn(), bin: claudeBin({ HOME: "/h" }, () => true) });
    await ask({ text: "hi", history: [] });
    expect(exec.mock.calls[0]![0]).toBe("/h/.local/bin/claude");
  });
  it("logs why a spawn failed instead of swallowing it", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    const exec = vi.fn<Exec>(async () => { throw Object.assign(new Error("spawn claude ENOENT"), { code: "ENOENT" }); });
    const ask = createClaudeAsk({ exec, launch: vi.fn(), notify: vi.fn() });
    expect((await ask({ text: "hi", history: [] })).say).toBe(FAILED);
    expect(err).toHaveBeenCalledWith(expect.stringContaining("ENOENT"));
    err.mockRestore();
  });
});

describe("createClaudeAsk", () => {
  const notify = vi.fn<Notify>(async () => {});
  const launch = vi.fn<Launch>();
  it("answers through exec with a 60 s timeout", async () => {
    const exec = vi.fn<Exec>(async () => envelope({ say: "All green." }));
    const out = await createClaudeAsk({ exec, launch, notify })({ text: "status?", history: [] });
    expect(out).toEqual({ say: "All green." });
    expect(exec.mock.calls[0]?.[2]).toEqual({ timeoutMs: 60_000 });
  });
  it("turns a timeout and a crash into a friendly line", async () => {
    const slow = createClaudeAsk({ exec: () => Promise.reject(Object.assign(new Error("t"), { killed: true })), launch, notify });
    expect((await slow({ text: "x", history: [] })).say).toBe(TOO_SLOW);
    const bad = createClaudeAsk({ exec: () => Promise.reject(new Error("boom")), launch, notify });
    expect((await bad({ text: "x", history: [] })).say).toBe(FAILED);
  });
  it("starts background work with the same flags and tells the founder when done", async () => {
    const ask = createClaudeAsk({ exec: async () => envelope({ say: "", background: "rerun the nightly build" }), launch, notify });
    expect((await ask({ text: "rebuild", history: [] })).say).toBe(STARTED);
    const [file, args, done] = launch.mock.calls[0] ?? [];
    expect(file).toBe("claude");
    expect(args).toContain("--disallowedTools");
    done?.(envelope({ say: "Build finished green." }));
    expect(notify).toHaveBeenCalledWith("Background task done: Build finished green.");
  });
});

describe("POST /api/ask", () => {
  it("sends any text to ask and returns the spoken reply", async () => {
    const res = await post(createApp(createMockAdapter()), { text: "where are we on lantern", history: [] });
    expect(res.status).toBe(200);
    expect(((await res.json()) as { text: string }).text).toContain("Lantern is green");
  });
  it("rejects an empty line and a long history", async () => {
    const app = createApp(createMockAdapter());
    expect((await post(app, { text: "  " })).status).toBe(400);
    const history = Array.from({ length: 7 }, () => ({ role: "user", text: "a" }));
    expect((await post(app, { text: "x", history })).status).toBe(400);
  });
  it("turns a risky confirm (a merge to main) into a tier 3 card and runs nothing", async () => {
    const body = (await (await post(createApp(createMockAdapter()), { text: "promote lantern" })).json()) as { card?: { cardId: string; card: { commandId: string; tier: number } } };
    expect(body.card?.card.commandId).toBe("merge-pr");
    expect(body.card?.card.tier).toBe(3);
    expect(body.card?.cardId).toBeTruthy();
  });
  it("runs a reversible confirm on the spot and says what it did, with no card", async () => {
    const ask = async () => ({ say: "Done.", confirm: { commandId: "build-now", args: { projectId: "lantern" }, summary: "x" } });
    const body = (await (await post(createApp(createMockAdapter(), undefined, { ask }), { text: "go" })).json()) as { text: string; card?: unknown };
    expect(body.card).toBeUndefined();
    expect(body.text).toBe("Started a build on lantern.");
  });
});
