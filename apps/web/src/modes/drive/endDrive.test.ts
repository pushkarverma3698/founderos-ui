import { afterEach, describe, expect, it, vi } from "vitest";
import { createEnder } from "./endDrive.js";

afterEach(() => vi.unstubAllGlobals());
const reply = (text: string) => vi.fn(async (u: string) => (u ? new Response(JSON.stringify({ tripId: "web", text }), { status: 200 }) : Response.error()));

describe("End drive", () => {
  it("says the sentence once, then leaves, however often it is tapped", async () => {
    const f = reply("This drive: 1 parked.");
    vi.stubGlobal("fetch", f);
    const said: string[] = [];
    const left = vi.fn();
    const end = createEnder("2026-12-02T08:00:00.000Z", left, async (t) => void said.push(t));
    await Promise.all([end(), end()]);
    await end();
    expect(said).toEqual(["This drive: 1 parked."]);
    expect(left).toHaveBeenCalledTimes(1);
    expect(f).toHaveBeenCalledTimes(1);
    expect(f.mock.calls[0]?.[0]).toContain("/api/drive/summary?since=2026-12-02T08%3A00%3A00.000Z");
  });
  it("leaves in silence when the summary cannot be had", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 500 })));
    const said: string[] = [];
    const left = vi.fn();
    await createEnder("2026-12-02T08:00:00.000Z", left, async (t) => void said.push(t))();
    expect(said).toEqual([]);
    expect(left).toHaveBeenCalledTimes(1);
  });
});
