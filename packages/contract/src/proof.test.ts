import { describe, expect, it } from "vitest";
import { parseProof } from "./proof.js";

const URL = "https://example.invalid/o/r/pull/9";

describe("parseProof", () => {
  it("reads How it was verified and a Not verified section with items", () => {
    const p = parseProof("Closes T-1\n\n## How it was verified\n- pnpm test: 40 passed\n- pnpm e2e green\n\n## Not verified\n- live GitHub: needs a key\n\n## Risk\nlow", URL);
    expect(p).toEqual({ status: "not-verified", verified: ["pnpm test: 40 passed", "pnpm e2e green"], notVerified: ["live GitHub: needs a key"], checksUrl: `${URL}/checks` });
  });
  it("accepts '## How verified'", () => {
    expect(parseProof("## How verified\n- ran it\n## Not verified\nNone", URL).verified).toEqual(["ran it"]);
  });
  it("matches the heading in capitals and with a reason", () => {
    expect(parseProof("## NOT VERIFIED\n- the car", URL).notVerified).toEqual(["the car"]);
    const p = parseProof("## NOT VERIFIED — needs a key\n", URL);
    expect(p.notVerified).toEqual(["needs a key"]);
    expect(p.status).toBe("not-verified");
  });
  it("is verified when Not verified holds only None or Nothing", () => {
    expect(parseProof("## How it was verified\n- ok\n## Not verified\n- None", URL).status).toBe("verified");
    expect(parseProof("## How it was verified\n- ok\n## Not verified\nNothing.", URL)).toMatchObject({ status: "verified", notVerified: [] });
    expect(parseProof("## How it was verified\n- ok", URL).status).toBe("verified");
    expect(parseProof("## How it was verified\n- ok\n## Not verified: none", URL)).toMatchObject({ status: "verified", notVerified: [] });
  });
  it("has no proof when neither section exists, or the body is empty", () => {
    expect(parseProof("", URL)).toEqual({ status: "none", verified: [], notVerified: [], checksUrl: `${URL}/checks` });
    expect(parseProof("## What changed\nstuff", URL).status).toBe("none");
  });
  it("skips fenced command output", () => {
    expect(parseProof("## How it was verified\n```\nnoisy\n```\n- real", URL).verified).toEqual(["real"]);
  });
  it("ignores the PR footer after Not verified: none", () => {
    expect(parseProof("## How it was verified\n- tests\n## Not verified\nnone\n\n🤖 Generated with [Claude Code](https://claude.com/claude-code)\n\nhttps://claude.ai/code/session_x", URL).notVerified).toEqual([]);
  });
  it("stops at a bare session URL line and at a --- rule, keeping real items", () => {
    const p = parseProof("## Not verified\n- live key\n\nhttps://claude.ai/code/session_x", URL);
    expect(p.notVerified).toEqual(["live key"]);
    expect(parseProof("## How it was verified\n- a\n---\n- stray", URL).verified).toEqual(["a"]);
  });
  it("does not read a # comment inside a fence as a heading", () => {
    expect(parseProof("## How it was verified\n```bash\n# run it\npnpm test\n```\n- e2e ok\n## Not verified\nnone", URL).verified).toContain("e2e ok");
  });
});
