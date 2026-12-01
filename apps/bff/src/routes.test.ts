import { describe, expect, it } from "vitest";
import {
  BriefSchema,
  DecisionActionResultSchema,
  DecisionListSchema,
  IdeaCreatedSchema,
  IdeaPreviewSchema,
  RoutineStartSchema,
  ProjectListSchema,
  ProjectSchema,
  RunListSchema,
} from "@founderos/contract";
import { createMockAdapter } from "./adapters/mock.js";
import { createApp } from "./app.js";

const post = (path: string, body?: unknown): [string, RequestInit] => [
  path,
  { method: "POST", headers: { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) },
];

function setup() {
  return createApp(createMockAdapter());
}

describe("read routes", () => {
  it("GET /api/brief parses, honours since, rejects junk", async () => {
    const app = setup();
    const week = new Date(Date.now() - 7 * 86_400_000).toISOString();
    const res = await app.request(`/api/brief?since=${encodeURIComponent(week)}`);
    expect(res.status).toBe(200);
    const brief = BriefSchema.parse(await res.json());
    expect(brief.projects.length).toBeGreaterThan(3);
    const none = BriefSchema.parse(await (await app.request(`/api/brief?since=${encodeURIComponent(new Date(Date.now() + 1000).toISOString())}`)).json());
    expect(none.projects.every((p) => p.lines.every((l) => l.kind === "ci-red"))).toBe(true);
    expect((await app.request("/api/brief")).status).toBe(200);
    expect((await app.request("/api/brief?since=nope")).status).toBe(400);
  });

  it("GET /api/decisions returns about 40 with money and send reasons", async () => {
    const { decisions } = DecisionListSchema.parse(await (await setup().request("/api/decisions")).json());
    expect(decisions.length).toBeGreaterThanOrEqual(38);
    expect(decisions.some((d) => d.reason === "money")).toBe(true);
    expect(decisions.some((d) => d.reason === "send")).toBe(true);
  });

  it("GET /api/projects and /api/projects/:id", async () => {
    const app = setup();
    const { projects } = ProjectListSchema.parse(await (await app.request("/api/projects")).json());
    expect(projects).toHaveLength(7);
    expect(projects.some((p) => p.ciState === "red")).toBe(true);
    const first = projects[0];
    if (!first) throw new Error("no projects");
    const one = ProjectSchema.parse(await (await app.request(`/api/projects/${first.id}`)).json());
    expect(one.id).toBe(first.id);
    expect((await app.request("/api/projects/nope")).status).toBe(404);
  });

  it("GET /api/runs has merged PRs and a red CI", async () => {
    const { runs } = RunListSchema.parse(await (await setup().request("/api/runs")).json());
    expect(runs.some((r) => r.prs.length > 0)).toBe(true);
    expect(runs.some((r) => r.ci === "red")).toBe(true);
  });
});

describe("ideas", () => {
  const card = { title: "Share button", why: "People ask for it", doneWhen: "It works" };
  it("preview writes nothing and suggests project, type and card; filing returns an id; bad input is 400", async () => {
    const app = setup();
    const preview = IdeaPreviewSchema.parse(await (await app.request(...post("/api/ideas/preview", { text: "Lantern needs a share button" }))).json());
    expect(preview).toMatchObject({ projectId: "lantern", type: "feature", matched: true });
    expect(preview.projects).toContain("harbor");
    expect(preview.card.doneWhen.length).toBeGreaterThan(0);
    const a = IdeaCreatedSchema.parse(await (await app.request(...post("/api/ideas", { projectId: "lantern", type: "feature", card }))).json());
    const b = IdeaCreatedSchema.parse(await (await app.request(...post("/api/ideas", { projectId: "harbor", type: "bug", card }))).json());
    expect(a.cardId).not.toBe(b.cardId);
    expect((await app.request(...post("/api/ideas", {}))).status).toBe(400);
    expect((await app.request(...post("/api/ideas", { projectId: "lantern", type: "epic", card }))).status).toBe(400);
    expect((await app.request(...post("/api/ideas", { projectId: "nope", type: "bug", card }))).status).toBe(400);
  });
  it("build now starts once, then says already running; unknown project is 400", async () => {
    const app = setup();
    const first = RoutineStartSchema.parse(await (await app.request(...post("/api/routines/lantern/start"))).json());
    expect(first).toEqual({ projectId: "lantern", state: "started", watchUrl: "/watch?project=lantern" });
    expect(RoutineStartSchema.parse(await (await app.request(...post("/api/routines/lantern/start"))).json()).state).toBe("already-running");
    expect((await app.request(...post("/api/routines/kestrel/start"))).status).toBe(200);
    expect((await app.request(...post("/api/routines/nope/start"))).status).toBe(400);
  });
  it("a cross-site form post (no JSON content type) is refused before it starts or files anything", async () => {
    const app = setup();
    const form = (path: string, type?: string): [string, RequestInit] => [path, { method: "POST", headers: type ? { "content-type": type } : {}, body: type ? "a=1" : undefined }];
    for (const type of [undefined, "application/x-www-form-urlencoded", "text/plain", "multipart/form-data; boundary=x"]) {
      expect((await app.request(...form("/api/routines/lantern/start", type))).status).toBe(415);
      expect((await app.request(...form("/api/ideas", type))).status).toBe(415);
    }
    expect(RoutineStartSchema.parse(await (await app.request(...post("/api/routines/lantern/start"))).json()).state).toBe("started");
    expect((await app.request("/api/health")).status).toBe(200);
  });
});

describe("decision actions respond held", () => {
  it("default, answer and later each return a held result; bad input is rejected", async () => {
    const app = setup();
    const ids = DecisionListSchema.parse(await (await app.request("/api/decisions")).json()).decisions.filter((d) => d.status === "waiting").map((d) => d.id);
    const [a, b, c] = ids;
    if (!a || !b || !c) throw new Error("need three waiting decisions");
    for (const [id, path, body] of [[a, "default", undefined], [b, "answer", { text: "Yes" }], [c, "later", undefined]] as const) {
      const res = await app.request(...post(`/api/decisions/${id}/${path}`, body));
      expect(res.status).toBe(200);
      expect(DecisionActionResultSchema.parse(await res.json())).toMatchObject({ id, action: path, state: "held" });
    }
    expect((await app.request(...post(`/api/decisions/${a}/default`))).status).toBe(409);
    expect((await app.request(...post("/api/decisions/nope/default"))).status).toBe(404);
    expect((await app.request(...post(`/api/decisions/${b}/answer`, { text: "" }))).status).toBe(400);
  });
});
