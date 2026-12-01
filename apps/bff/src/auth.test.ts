import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { createApp } from "./app.js";
import { createMockAdapter } from "./adapters/mock.js";
import { parseLogins } from "./auth.js";

const make = (allowed?: string[]) => createApp(createMockAdapter(), undefined, { allowedLogins: allowed });
const login = (v: string) => ({ headers: { "Tailscale-User-Login": v } });

describe("tailscale auth", () => {
  const app = make(parseLogins("alice@example.com, bob@example.com"));
  it("403 when the header is missing", async () => {
    expect((await app.request("/api/health")).status).toBe(403);
  });
  it("403 when the login is not allowed", async () => {
    expect((await app.request("/api/health", login("mallory@example.com"))).status).toBe(403);
  });
  it("200 for an allowed login", async () => {
    expect((await app.request("/api/health", login("alice@example.com"))).status).toBe(200);
  });
  it("denies everyone when the list is empty", async () => {
    expect((await make(parseLogins("")).request("/api/health", login("alice@example.com"))).status).toBe(403);
  });
  it("stays open when auth is not enabled", async () => {
    expect((await make().request("/api/health")).status).toBe(200);
  });
});

describe("static web", () => {
  const dir = mkdtempSync(join(tmpdir(), "web-"));
  mkdirSync(join(dir, "assets"));
  writeFileSync(join(dir, "index.html"), "<html>spa</html>");
  writeFileSync(join(dir, "assets", "a.js"), "x=1");
  const app = createApp(createMockAdapter(), undefined, { webDist: dir });
  it("serves files, falls back to index for routes, keeps /api and traversal out", async () => {
    expect(await (await app.request("/assets/a.js")).text()).toBe("x=1");
    expect(await (await app.request("/projects/x")).text()).toContain("spa");
    expect((await app.request("/assets/missing.js")).status).toBe(404);
    expect((await app.request("/api/nope")).status).toBe(404);
    expect((await app.request("/api/health")).status).toBe(200);
    expect((await app.request("/..%2f..%2fetc/passwd")).status).toBe(404);
    expect((await app.request("/%E0%A4%A")).status).toBe(404);
  });
});
