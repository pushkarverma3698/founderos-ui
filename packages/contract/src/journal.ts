import { z } from "zod";
import { ChannelSchema } from "./command.js";

/** One command that ran ok. Decisions that were undone inside the hold are removed again, so they never count. */
export const JournalEntrySchema = z.object({
  command: z.enum(["take-default", "answer", "later", "done", "cant", "park", "build-now", "file-idea", "merge-pr"]),
  /** Set by the BFF so an undo removes exactly the entry its action wrote. */
  id: z.string().optional(),
  decisionId: z.string().optional(),
  channel: ChannelSchema,
  outcome: z.string(),
  at: z.string().datetime({ offset: true }),
});
export type JournalEntry = z.infer<typeof JournalEntrySchema>;

export const DriveSummarySchema = z.object({ tripId: z.string(), text: z.string() });
export type DriveSummary = z.infer<typeof DriveSummarySchema>;

export const NOTHING_DECIDED = "Nothing was decided on this drive.";

const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

/** The one sentence read when a drive ends and shown in the next Brief. Pure: the window is startedAt..endedAt (open = no end). */
export function driveSummary(entries: JournalEntry[], trip: { startedAt: string; endedAt?: string }, waiting: number): string {
  const from = Date.parse(trip.startedAt);
  const to = trip.endedAt ? Date.parse(trip.endedAt) : Infinity;
  const mine = entries.filter((x) => {
    const t = Date.parse(x.at);
    return t >= from && t <= to;
  });
  if (mine.length === 0) return NOTHING_DECIDED;
  const n = (...c: JournalEntry["command"][]): number => mine.filter((x) => c.includes(x.command)).length;
  const answered = n("take-default", "answer");
  const defaults = n("take-default");
  const parts: string[] = [];
  if (answered) parts.push(`${answered} answered${defaults ? ` (${defaults} took the default)` : ""}`);
  if (n("later")) parts.push(`${n("later")} snoozed`);
  if (n("done")) parts.push(`${n("done")} done`);
  if (n("cant")) parts.push(`${n("cant")} declined`);
  if (n("park")) parts.push(`${n("park")} parked`);
  if (n("build-now")) parts.push(plural(n("build-now"), "build started", "builds started"));
  if (n("merge-pr")) parts.push(`${n("merge-pr")} merged`);
  if (n("file-idea")) parts.push(plural(n("file-idea"), "idea filed", "ideas filed"));
  return `This drive: ${parts.join(", ")}${waiting > 0 ? `; ${waiting} still waiting` : ""}.`;
}
