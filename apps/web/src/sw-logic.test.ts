import { describe, expect, it } from "vitest";
import { assetsIn, kindOf, parsePush, targetUrl } from "./sw-logic.js";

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

describe("kindOf", () => {
  it("caches the three reads and the app shell, never a write", () => {
    expect(kindOf("GET", "cors", "/api/decisions", "/")).toBe("api");
    expect(kindOf("GET", "cors", "/api/brief", "/")).toBe("api");
    expect(kindOf("GET", "cors", "/api/projects", "/")).toBe("api");
    expect(kindOf("POST", "cors", "/api/decisions/d-1/answer", "/")).toBeUndefined();
    expect(kindOf("GET", "cors", "/api/events", "/")).toBeUndefined();
    expect(kindOf("GET", "cors", "/api/health", "/")).toBeUndefined();
    expect(kindOf("GET", "navigate", "/decide", "/")).toBe("page");
    expect(kindOf("GET", "no-cors", "/assets/index-ab12.js", "/")).toBe("asset");
  });
  it("under /demo/ only caches inside its own scope", () => {
    expect(kindOf("GET", "cors", "/demo/api/decisions", "/demo/")).toBe("api");
    expect(kindOf("GET", "cors", "/api/decisions", "/demo/")).toBeUndefined();
    expect(kindOf("GET", "navigate", "/demo/watch", "/demo/")).toBe("page");
    expect(kindOf("GET", "navigate", "/decide", "/demo/")).toBeUndefined();
  });
});

describe("assetsIn", () => {
  it("lists the scoped scripts and styles", () => {
    const html = '<link href="/demo/assets/a.css"><script src="/demo/assets/a.js"></script><a href="//evil.example/x">';
    expect(assetsIn(html, "/demo/")).toEqual(["/demo/assets/a.css", "/demo/assets/a.js"]);
  });
});
