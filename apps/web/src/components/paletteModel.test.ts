import { describe, expect, it } from "vitest";
import { listCommands } from "@founderos/contract";
import { entriesFor, fuzzy } from "./paletteModel.js";

describe("palette search", () => {
  it("matches letters in order and ranks prefixes first", () => {
    expect(fuzzy("tkdf", "Take the default")).toBeDefined();
    expect(fuzzy("zzz", "Take the default")).toBeUndefined();
    const labels = entriesFor(listCommands().commands, "bri").map((e) => e.label);
    expect(labels[0]).toBe("Brief me");
  });
  it("lists every registry command with no query", () => {
    const n = listCommands().commands.length;
    expect(entriesFor(listCommands().commands, "").filter((e) => e.kind === "command")).toHaveLength(n);
  });
  it("finds a tier 3 command by fuzzy text", () => {
    const e = entriesFor(listCommands().commands, "mrg")[0];
    expect(e?.kind === "command" && e.command.id).toBe("merge-pr");
  });
});
