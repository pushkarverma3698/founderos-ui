import { describe, expect, it } from "vitest";
import { parsePush, targetUrl } from "./sw-logic.js";

describe("service worker logic", () => {
  it("parses a digest and survives garbage", () => {
    const p = { title: "FounderOS", body: "2 decisions waiting", url: "/decide", ids: ["decision:a"] };
    expect(parsePush(JSON.stringify(p))).toEqual(p);
    expect(parsePush("nope").url).toBe("/decide");
    expect(parsePush(undefined).url).toBe("/decide");
  });
  it("opens Decide for decisions and the PR for red CI, and nothing off-site over http", () => {
    expect(targetUrl("/decide", "https://x.ts.net")).toBe("/decide");
    expect(targetUrl("https://github.com/o/r/pull/7", "https://x.ts.net")).toBe("https://github.com/o/r/pull/7");
    expect(targetUrl("http://evil.example/", "https://x.ts.net")).toBe("/decide");
    expect(targetUrl("//evil.example/", "https://x.ts.net")).toBe("/decide");
    expect(targetUrl("javascript:alert(1)", "https://x.ts.net")).toBe("/decide");
  });
});
