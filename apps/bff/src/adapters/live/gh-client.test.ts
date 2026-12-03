import { describe, expect, it } from "vitest";
import { createGhClient, GithubLimitError, parseInclude } from "./gh-client.js";
import type { Exec } from "./exec.js";

const T0 = Date.parse("2026-12-03T10:00:00Z");
const ok = (body: unknown, etag = '"v1"') => `HTTP/2.0 200 OK\r\nEtag: ${etag}\r\nX-Ratelimit-Remaining: 4000\r\n\r\n${JSON.stringify(body)}`;
const fail = (stdout: string, stderr: string) => Object.assign(new Error(stderr), { stdout, stderr });
const notModified = () => fail("HTTP/2.0 304 Not Modified\r\nEtag: \"v1\"\r\n\r\n", "gh: HTTP 304");
const limited = (resetSec: number) =>
  fail(`HTTP/2.0 403 Forbidden\r\nX-Ratelimit-Remaining: 0\r\nX-Ratelimit-Reset: ${resetSec}\r\n\r\n{"message":"API rate limit exceeded for user ID 1."}`, "gh: API rate limit exceeded for user ID 1. (HTTP 403)");

/** A scripted gh: each call takes the next answer; every argv is kept. */
function scripted(answers: Array<string | Error>) {
  const calls: string[][] = [];
  const exec: Exec = async (file, args) => {
    calls.push([file, ...args]);
    const next = answers.shift();
    if (next === undefined) throw new Error(`unexpected ${args.join(" ")}`);
    if (next instanceof Error) throw next;
    return next;
  };
  return { exec, calls };
}

describe("parseInclude", () => {
  it("splits status, headers and body; plain output is all body", () => {
    const r = parseInclude(ok({ a: 1 }));
    expect(r.status).toBe(200);
    expect(r.headers.get("etag")).toBe('"v1"');
    expect(JSON.parse(r.body)).toEqual({ a: 1 });
    expect(parseInclude('{"a":1}')).toMatchObject({ status: null, body: '{"a":1}' });
  });
});

describe("gh client", () => {
  it("serves the cache inside the TTL, then asks with If-None-Match and a 304 keeps the body", async () => {
    let t = T0;
    const { exec, calls } = scripted([ok({ n: 1 }), notModified()]);
    const gh = createGhClient(exec, { now: () => t, log: () => {} });
    expect(await gh.get("repos/o/r/pulls", 60_000)).toEqual({ n: 1 });
    t += 30_000;
    expect(await gh.get("repos/o/r/pulls", 60_000)).toEqual({ n: 1 });
    expect(calls).toHaveLength(1);
    t += 40_000;
    expect(await gh.get("repos/o/r/pulls", 60_000)).toEqual({ n: 1 });
    expect(calls[1]).toEqual(["gh", "api", "repos/o/r/pulls", "-i", "-H", 'If-None-Match: "v1"']);
  });

  it("on a rate limit serves the last value marked stale with its time, and stops asking until the reset", async () => {
    let t = T0;
    const reset = Math.floor((T0 + 20 * 60_000) / 1000);
    const { exec, calls } = scripted([ok({ n: 1 }), limited(reset), fail("", "rate_limit unreachable")]);
    const gh = createGhClient(exec, { now: () => t, log: () => {} });
    await gh.get("repos/o/r/pulls", 60_000);
    t += 12 * 60_000;
    expect(await gh.get("repos/o/r/pulls", 60_000)).toEqual({ n: 1 });
    const lim = await gh.limit();
    expect(lim).toEqual({ since: new Date(t).toISOString(), resetAt: new Date(reset * 1000).toISOString(), dataFrom: new Date(T0).toISOString() });
    t += 5 * 60_000;
    expect(await gh.get("repos/o/r/pulls", 60_000)).toEqual({ n: 1 });
    expect(calls.filter((c) => c[2] === "repos/o/r/pulls")).toHaveLength(2); // no third ask while the limit holds
  });

  it("with nothing cached a rate limit throws GithubLimitError", async () => {
    const { exec } = scripted([limited(Math.floor(T0 / 1000) + 600)]);
    const gh = createGhClient(exec, { now: () => T0, log: () => {} });
    await expect(gh.get("repos/o/r/pulls", 60_000)).rejects.toBeInstanceOf(GithubLimitError);
  });

  it("live reads never use the cache and never serve stale", async () => {
    const { exec, calls } = scripted([ok({ head: { sha: "a" } }), ok({ head: { sha: "b" } }), limited(Math.floor(T0 / 1000) + 600)]);
    const gh = createGhClient(exec, { now: () => T0, log: () => {} });
    expect(await gh.get("repos/o/r/pulls/7", 60_000)).toEqual({ head: { sha: "a" } });
    expect(await gh.live("repos/o/r/pulls/7")).toEqual({ head: { sha: "b" } });
    expect(calls[1]).toEqual(["gh", "api", "repos/o/r/pulls/7", "-i"]);
    await expect(gh.live("repos/o/r/pulls/7")).rejects.toBeInstanceOf(GithubLimitError);
  });

  it("sees a limit spent by another process through the free rate_limit check", async () => {
    const { exec, calls } = scripted([ok({ n: 1 }), JSON.stringify({ resources: { core: { remaining: 0, reset: Math.floor(T0 / 1000) + 900 } } })]);
    const gh = createGhClient(exec, { now: () => T0, log: () => {} });
    await gh.get("repos/o/r/pulls", 60_000);
    expect((await gh.limit())?.dataFrom).toBe(new Date(T0).toISOString());
    expect(calls[1]).toEqual(["gh", "api", "rate_limit"]);
  });

  it("stops reporting the limit once its reset has passed", async () => {
    let t = T0;
    const { exec } = scripted([limited(Math.floor(T0 / 1000) + 600), fail("", "rate_limit unreachable")]);
    const gh = createGhClient(exec, { now: () => t, log: () => {} });
    await expect(gh.get("p", 60_000)).rejects.toBeInstanceOf(GithubLimitError);
    expect(await gh.limit()).not.toBeNull();
    t += 11 * 60_000;
    expect(await gh.limit()).toBeNull();
  });

  it("keeps at most 500 paths, dropping the oldest", async () => {
    let asked = 0;
    const gh2 = createGhClient(async () => (asked++, ok({ n: 1 })), { now: () => T0, log: () => {} });
    for (let i = 0; i < 501; i++) await gh2.get(`p${i}`, 60_000);
    asked = 0;
    await gh2.get("p500", 60_000); // newest: still cached
    expect(asked).toBe(0);
    await gh2.get("p0", 60_000); // oldest: evicted, asked again
    expect(asked).toBe(1);
  });

  it("logs what it spent every 5 minutes", async () => {
    let t = T0;
    const lines: string[] = [];
    const { exec } = scripted([ok({ n: 1 }), notModified(), ok({ n: 2 }, '"v2"')]);
    const gh = createGhClient(exec, { now: () => t, log: (m) => lines.push(m) });
    await gh.get("p", 0);
    t += 60_000;
    await gh.get("p", 0);
    t += 5 * 60_000;
    await gh.get("p", 0);
    expect(lines).toEqual(["gh: 2 requests in 6 min, 1 counted, 1 not modified (free)"]);
  });
});
