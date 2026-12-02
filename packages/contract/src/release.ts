import { z } from "zod";

/** Where a project's beta branch stands against main and prod. Absent when the repo has no beta branch. */
export const ReleaseSchema = z.object({
  aheadBy: z.number().int().nonnegative(),
  promotionPr: z.object({ number: z.number().int().positive(), url: z.string(), ci: z.enum(["green", "red", "none"]) }).optional(),
  /** When pr-automerge next runs; only set while a green promotion PR waits for it. */
  nextAutomergeAt: z.string().datetime().optional(),
  prod: z.object({ sha: z.string(), at: z.string().datetime() }).optional(),
});
export type Release = z.infer<typeof ReleaseSchema>;

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const two = (n: number): string => String(n).padStart(2, "0");
const hhmm = (d: Date): string => `${two(d.getUTCHours())}:${two(d.getUTCMinutes())}`;

/** The one line, UTC: "beta 4 ahead · promotion #1426 CI green · merges itself at 15:47 · prod 100efb92 since 1 Dec 20:52". */
export function releaseText(r: Release): string {
  const parts: string[] = [];
  const pr = r.promotionPr;
  if (r.aheadBy === 0) parts.push("beta level with main");
  else if (!pr) parts.push(`beta ${r.aheadBy} ahead, no promotion PR`);
  else {
    parts.push(`beta ${r.aheadBy} ahead`);
    parts.push(`promotion #${pr.number} CI ${pr.ci === "none" ? "pending" : pr.ci}`);
    if (r.nextAutomergeAt) parts.push(`merges itself at ${hhmm(new Date(r.nextAutomergeAt))}`);
  }
  if (r.prod) {
    const at = new Date(r.prod.at);
    parts.push(`prod ${r.prod.sha.slice(0, 8)} since ${at.getUTCDate()} ${MONTHS[at.getUTCMonth()]} ${hhmm(at)}`);
  } else parts.push("no deploy seen");
  return parts.join(" · ");
}
