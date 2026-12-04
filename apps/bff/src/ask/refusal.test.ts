import { describe, expect, it, vi } from "vitest";
import type { Exec } from "../adapters/live/exec.js";
import { createClaudeAsk, FAILED, TOO_SLOW, type Notify } from "./claude.js";
import { LOGIN_SAY } from "./refusal.js";

const billing = JSON.stringify({
  type: "result", subtype: "success", is_error: true, terminal_reason: "api_error", api_error_status: 403,
  result: "Claude Code can't use your Claude subscription, usually because a payment is past due · Pay or renew at https://claude.ai/settings/billing",
  session_id: "00000000-0000-4000-8000-000000000000",
});
const exit1 = () => Object.assign(new Error("Command failed: claude -p SECRET PROMPT TEXT"), { code: 1, stdout: billing, stderr: "" });

describe("refused Claude login", () => {
  it("logs the reason, speaks the login line, notifies once per hour", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    let now = 1_000_000;
    const notify = vi.fn<Notify>(async () => {});
    const exec = vi.fn<Exec>(async () => { throw exit1(); });
    const ask = createClaudeAsk({ exec, launch: vi.fn(), notify, now: () => now });
    expect((await ask({ text: "x", history: [] })).say).toBe(LOGIN_SAY);
    expect((await ask({ text: "x", history: [] })).say).toBe(LOGIN_SAY);
    expect(notify).toHaveBeenCalledTimes(1);
    expect(notify.mock.calls[0]![0]).toContain("The app's Claude login is refused: Claude Code can't use your Claude subscription");
    expect(err.mock.calls.flat().join(" ")).toContain("payment is past due");
    expect(err.mock.calls.flat().join(" ")).not.toContain("SECRET PROMPT");
    expect(notify.mock.calls[0]![0]).not.toContain("SECRET PROMPT");
    now += 60 * 60 * 1000 + 1;
    await ask({ text: "x", history: [] });
    expect(notify).toHaveBeenCalledTimes(2);
    err.mockRestore();
  });
  it("keeps the old apologies for timeouts and unparsable failures", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    const notify = vi.fn<Notify>(async () => {});
    const slow = createClaudeAsk({ exec: () => Promise.reject(Object.assign(new Error("t"), { killed: true, stdout: "" })), launch: vi.fn(), notify });
    expect((await slow({ text: "x", history: [] })).say).toBe(TOO_SLOW);
    const junk = createClaudeAsk({ exec: () => Promise.reject(Object.assign(new Error("b"), { stdout: "not json" })), launch: vi.fn(), notify });
    expect((await junk({ text: "x", history: [] })).say).toBe(FAILED);
    expect(notify).not.toHaveBeenCalled();
    err.mockRestore();
  });
});
