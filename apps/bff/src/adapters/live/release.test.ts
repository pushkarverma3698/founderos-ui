import { describe, expect, it } from "vitest";
import { parseNextRun, releaseLine } from "./release.js";

const NOW = Date.parse("2026-12-02T12:00:00Z");
const NEXT = String(Date.parse("2026-12-02T15:47:00Z") / 1000);
const compare = { ahead_by: 4, status: "ahead" };
const prs = [{ number: 1426, html_url: "https://example.invalid/o/r/pull/1426", draft: false, head: { ref: "chore/promote-2026-12-02" } }];
const deploy = { workflow_runs: [{ head_sha: "100efb92aaaabbbb", updated_at: "2026-12-01T20:52:00Z" }] };

describe("releaseLine", () => {
  it("has none when there is no beta branch", () => {
    expect(releaseLine({ compare: null, prs: [], deployRun: null, nextRun: null }, NOW)).toBeUndefined();
  });
  it("shows a green promotion PR, its merge time and prod", () => {
    expect(releaseLine({ compare, prs, deployRun: deploy, promotionCi: "green", nextRun: `NextElapseUSecRealtime=@${NEXT}\n` }, NOW)).toEqual({
      aheadBy: 4,
      promotionPr: { number: 1426, url: "https://example.invalid/o/r/pull/1426", ci: "green" },
      nextAutomergeAt: "2026-12-02T15:47:00.000Z",
      prod: { sha: "100efb92aaaabbbb", at: "2026-12-01T20:52:00Z" },
    });
  });
  it("says no PR when none is open", () => {
    expect(releaseLine({ compare, prs: [], deployRun: deploy, nextRun: `NextElapseUSecRealtime=@${NEXT}` }, NOW)).toEqual({ aheadBy: 4, prod: { sha: "100efb92aaaabbbb", at: "2026-12-01T20:52:00Z" } });
  });
  it("has no prod when the deploy workflow is a 404", () => {
    expect(releaseLine({ compare, prs: [], deployRun: null, nextRun: null }, NOW)).toEqual({ aheadBy: 4 });
  });
  it("gives no merge time while CI is red or the time has passed", () => {
    expect(releaseLine({ compare, prs, deployRun: null, promotionCi: "red", nextRun: `x=@${NEXT}` }, NOW)?.nextAutomergeAt).toBeUndefined();
    expect(releaseLine({ compare, prs, deployRun: null, promotionCi: "green", nextRun: `x=@${NEXT}` }, NOW + 4 * 3_600_000)?.nextAutomergeAt).toBeUndefined();
  });
  it("ignores an unrelated PR to main", () => {
    const other = [{ number: 7, html_url: "https://example.invalid/pull/7", head: { ref: "feat/x" } }];
    expect(releaseLine({ compare, prs: other, deployRun: null, nextRun: null }, NOW)?.promotionPr).toBeUndefined();
  });
});

describe("parseNextRun", () => {
  it("is undefined for an empty timer", () => expect(parseNextRun("NextElapseUSecRealtime=\n")).toBeUndefined());
});

describe("releaseLine with a timer-deployed sha", () => {
  const sha = "a".repeat(40);
  it("shows the timer's sha and time, ahead of deploy.yml", () => {
    expect(releaseLine({ compare, prs: [], deployRun: deploy, nextRun: null, deployed: { sha, at: "2026-12-02T09:30:00.000Z" } }, NOW)?.prod).toEqual({ sha, at: "2026-12-02T09:30:00.000Z" });
  });
  it("falls back to deploy.yml when there is no timer file", () => {
    expect(releaseLine({ compare, prs: [], deployRun: deploy, nextRun: null, deployed: null }, NOW)?.prod?.sha).toBe("100efb92aaaabbbb");
  });
});
