import { describe, expect, it } from "vitest";
import { createDeployed, deployedFiles } from "./deployed.js";

const REPO = "pushkarverma3698/founderos-ui";
const SHA = "7ccb4301261004f3ed213467eddf50a13d9c4807";
const MTIME = Date.parse("2026-12-02T09:30:00Z");

describe("createDeployed (fake fs)", () => {
  it("reads the sha and mtime for the default repo", async () => {
    const seen: string[] = [];
    const get = createDeployed(async (p) => (seen.push(p), { text: `${SHA}\n`, mtimeMs: MTIME }), () => undefined);
    expect(await get(REPO)).toEqual({ sha: SHA, at: "2026-12-02T09:30:00.000Z" });
    expect(seen).toEqual(["/opt/founderos-ui/.deployed"]);
  });
  it("is null for a repo with no file configured, without reading", async () => {
    const get = createDeployed(async () => { throw new Error("must not read"); }, () => undefined);
    expect(await get("o/other")).toBeNull();
  });
  it("is null and logs once when the file is missing", async () => {
    const logs: string[] = [];
    const get = createDeployed(async () => { throw new Error("ENOENT"); }, (_k, m) => logs.push(m));
    expect(await get(REPO)).toBeNull();
    expect(logs).toHaveLength(1);
  });
  it("is null for text that is not a 40-char sha", async () => {
    const get = createDeployed(async () => ({ text: "garbage\n", mtimeMs: MTIME }), () => undefined);
    expect(await get(REPO)).toBeNull();
  });
  it("maps more repos from the env", () => {
    expect(deployedFiles("o/a=/x/.d, o/b=/y/.d")).toMatchObject({ "o/a": "/x/.d", "o/b": "/y/.d", [REPO]: "/opt/founderos-ui/.deployed" });
  });
});
