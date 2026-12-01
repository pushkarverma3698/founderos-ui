import { Hono } from "hono";
import { ProjectListSchema, ProjectSchema, RunListSchema } from "@founderos/contract";
import type { Project } from "@founderos/contract";
import type { Deps } from "./deps.js";

export function projectRoutes({ adapter, decisions }: Deps): Hono {
  const r = new Hono();
  // Waiting counts come from the BFF view, so held and snoozed decisions are not counted.
  const counted = async (projects: Project[]): Promise<Project[]> => {
    const all = await decisions.list();
    return projects.map((p) => ({ ...p, decisionsWaiting: all.filter((d) => d.projectId === p.id && d.status === "waiting").length }));
  };

  r.get("/api/projects", async (c) => c.json(ProjectListSchema.parse({ projects: await counted(await adapter.listProjects()) })));
  r.get("/api/projects/:id", async (c) => {
    const p = await adapter.getProject(c.req.param("id"));
    if (!p) return c.json({ error: "no such project" }, 404);
    const [counts] = await counted([p]);
    return c.json(ProjectSchema.parse(counts));
  });
  r.get("/api/runs", async (c) => c.json(RunListSchema.parse({ runs: await adapter.listRuns() })));
  return r;
}
