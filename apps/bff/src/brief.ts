import type { Brief, BriefLine, BriefProject, Decision, Run } from "@founderos/contract";

const plural = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;

/** What a finished routine run says: "built 2", "no tasks", "failed". Running ones say so. */
export function runResultText(run: Pick<Run, "routine" | "state" | "prs">): string {
  switch (run.state) {
    case "failed":
      return `${run.routine} failed`;
    case "running":
      return `${run.routine} is running`;
    case "skipped":
      return `${run.routine}: no tasks`;
    case "ok":
      return `${run.routine} built ${run.prs.length}`;
  }
}

/** The lines for one project since `from`: merged PRs (linked), each run's result, new decisions (linked into Decide). */
export function collectLines(projectId: string, runs: Run[], waiting: Decision[], from: number): BriefLine[] {
  const out: BriefLine[] = [];
  for (const r of runs.filter((x) => x.projectId === projectId && Date.parse(x.startedAt) >= from)) {
    const at = r.endedAt ?? r.startedAt;
    for (const pr of r.prs) out.push({ kind: "merged", text: `Merged #${pr.number}: ${pr.title}`, at, href: pr.url, ...(pr.proof ? { proof: pr.proof } : {}) });
    out.push({ kind: "run", text: runResultText(r), at });
  }
  for (const d of waiting.filter((x) => x.projectId === projectId && Date.parse(x.askedAt) >= from)) {
    out.push({ kind: "decision", text: `Needs you: ${d.title}`, at: d.askedAt, href: "/decide" });
  }
  return out.sort((a, b) => b.at.localeCompare(a.at));
}

/** Headline from counts, detail from titles. Pure: no model, so nothing is invented. */
export function describeProject(p: BriefProject): { headline: string; detail: string } {
  const count = (k: BriefLine["kind"]): BriefLine[] => p.lines.filter((l) => l.kind === k);
  const merged = count("merged");
  const decisions = count("decision");
  const parts: string[] = [];
  if (merged.length) parts.push(`${merged.length} merged`);
  const unproven = merged.filter((l) => l.proof && l.proof.status !== "verified").length;
  if (unproven) parts.push(`${unproven} not verified`);
  if (count("ci-red").length) parts.push("CI red");
  if (decisions.length) parts.push(`${plural(decisions.length, "decision")} for you`);
  const runs = count("run");
  if (!parts.length && runs.length) parts.push(plural(runs.length, "run"));
  const detail = [
    ...merged.map((l) => l.text.replace(/^Merged #\d+: /, "")),
    ...runs.map((l) => l.text),
    ...decisions.map((l) => l.text.replace(/^Needs you: /, "")),
  ].join(". ");
  return { headline: `${p.name}: ${parts.join(", ")}`, detail };
}

/** Adds headline and detail to every project. */
export function withText(brief: Brief): Brief {
  return { ...brief, projects: brief.projects.map((p) => ({ ...p, ...describeProject(p) })) };
}

/** What the orb says for the whole brief: each project's headline then its detail. */
export function spokenText(brief: Brief): string {
  return brief.projects
    .map((p) => {
      const d = p.headline && p.detail !== undefined ? p : { ...p, ...describeProject(p) };
      return d.detail ? `${d.headline}. ${d.detail}.` : `${d.headline}.`;
    })
    .join(" ");
}
