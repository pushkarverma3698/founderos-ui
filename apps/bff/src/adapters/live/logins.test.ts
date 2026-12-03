import { describe, expect, it } from "vitest";
import { createLogins } from "./logins.js";

describe("createLogins read errors", () => {
  it("logs nothing when the expiry file is missing (ENOENT)", async () => {
    const logs: string[] = [];
    const readText = async () => {
      throw Object.assign(new Error("ENOENT: no such file"), { code: "ENOENT" });
    };
    const out = await createLogins(readText, (_k, m) => void logs.push(m), "/x/login-expiry.json").expiring(Date.now());
    expect(out).toEqual([]);
    expect(logs).toEqual([]);
  });

  it("still logs other read errors", async () => {
    const logs: string[] = [];
    const readText = async () => {
      throw Object.assign(new Error("EACCES: denied"), { code: "EACCES" });
    };
    const out = await createLogins(readText, (_k, m) => void logs.push(m), "/x/login-expiry.json").expiring(Date.now());
    expect(out).toEqual([]);
    expect(logs).toHaveLength(1);
  });
});
