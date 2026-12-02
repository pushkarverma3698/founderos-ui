import { describe, expect, it } from "vitest";
import { createLiveAdapter } from "./adapters/live/index.js";
import { createFakeExec } from "./adapters/live/fake-exec.js";
import { createMockAdapter } from "./adapters/mock.js";
import { collectLines, describeProject, spokenText } from "./brief.js";

const NOW = Date.parse("2026-11-30T12:00:00Z");

describe("Brief merged lines carry proof", () => {
  it("live: the PR body from the pulls list becomes line.proof, with no extra gh call", async () => {
    const fake = createFakeExec();
    const adapter = createLiveAdapter({ exec: fake.exec, now: () => NOW });
    const brief = await adapter.getBrief(new Date("2026-11-29T00:00:00Z"));
    const line = brief.projects.find((p) => p.projectId === "lantern")?.lines.find((l) => l.kind === "merged");
    expect(line?.text).toBe("Merged #12: Add the invented widget");
    expect(line?.proof).toEqual({
      status: "not-verified",
      verified: ["pnpm test: 12 passed", "pnpm e2e: phone and desktop screenshots"],
      notVerified: ["Live GitHub: needs a key", "Android Auto: no head unit"],
      checksUrl: "https://example.invalid/example-org/lantern/pull/12/checks",
    });
    const pullsLists = fake.calls.filter((c) => c[0] === "gh" && c[2]?.includes("/pulls?state=closed"));
    expect(pullsLists.length).toBe(new Set(pullsLists.map((c) => c[2])).size); // one list call per repo, as before
    expect(fake.calls.some((c) => c.join(" ").match(/pulls\/\d+(\s|$)/))).toBe(false); // no per-PR fetch
  });

  it("mock: one line per badge", async () => {
    const brief = await createMockAdapter().getBrief(new Date(0));
    const statuses = brief.projects.flatMap((p) => p.lines).filter((l) => l.kind === "merged").map((l) => l.proof?.status);
    expect(new Set(statuses)).toEqual(new Set(["verified", "not-verified", "none"]));
  });

  it("headline and spoken brief add 'M not verified'", () => {
    const p = { projectId: "p", name: "Lantern", ciState: "green" as const };
    const proof = (status: "verified" | "not-verified" | "none") => ({ status, verified: [], notVerified: [], checksUrl: "u/checks" });
    const T = "2026-12-01T10:00:00.000Z";
    const lines = [
      { kind: "merged" as const, text: "Merged #1: A", at: T, proof: proof("verified") },
      { kind: "merged" as const, text: "Merged #2: B", at: T, proof: proof("not-verified") },
      { kind: "merged" as const, text: "Merged #3: C", at: T, proof: proof("none") },
    ];
    expect(describeProject({ ...p, lines }).headline).toBe("Lantern: 3 merged, 2 not verified");
    expect(spokenText({ since: T, generatedAt: T, projects: [{ ...p, lines }] })).toContain("3 merged, 2 not verified");
    expect(describeProject({ ...p, lines: lines.slice(0, 1) }).headline).toBe("Lantern: 1 merged");
  });

  it("collectLines copies proof only when the PR has it", () => {
    const T = "2026-12-01T10:00:00.000Z";
    const lines = collectLines("p", [{ id: "r", projectId: "p", routine: "x", startedAt: T, state: "ok", ci: "green", prs: [{ number: 1, title: "a", url: "u" }] }], [], 0);
    expect(lines.find((l) => l.kind === "merged")).not.toHaveProperty("proof");
  });
});
