import { z } from "zod";

export const ProofSchema = z.object({
  /** verified: no open Not-verified items. not-verified: at least one. none: the PR body has neither section. */
  status: z.enum(["verified", "not-verified", "none"]),
  verified: z.array(z.string()),
  notVerified: z.array(z.string()),
  checksUrl: z.string(),
});
export type Proof = z.infer<typeof ProofSchema>;

const MAX_ITEMS = 8;
const MAX_LEN = 200;
const EMPTY = /^(none|nothing|n\/a|-)\.?$/i;

function items(lines: string[]): string[] {
  const out: string[] = [];
  let fenced = false;
  for (const raw of lines) {
    if (raw.trim().startsWith("```")) {
      fenced = !fenced;
      continue;
    }
    if (fenced) continue;
    const text = raw.replace(/^\s*(?:[-*+]|\d+[.)])\s+(?:\[[ xX]\]\s+)?/, "").trim();
    if (text && !EMPTY.test(text)) out.push(text.length > MAX_LEN ? `${text.slice(0, MAX_LEN - 1)}…` : text);
  }
  return out.slice(0, MAX_ITEMS);
}

/** Reads the How-verified and Not-verified sections of a PR body. Pure: what the body says, nothing more. */
export function parseProof(body: string | null | undefined, prUrl: string): Proof {
  const verified: string[] = [];
  const notVerified: string[] = [];
  let seen = false;
  let target: "v" | "n" | undefined;
  let buf: string[] = [];
  const flush = (reason: string): void => {
    if (!target) return;
    const got = items(buf);
    if (target === "v") verified.push(...got);
    else notVerified.push(...(got.length || !reason || EMPTY.test(reason) ? got : [reason]));
  };
  let reason = "";
  for (const line of (body ?? "").split(/\r?\n/)) {
    const h = /^#{1,6}\s+(.+?)\s*#*$/.exec(line);
    if (h) {
      flush(reason);
      buf = [];
      reason = "";
      const title = h[1] ?? "";
      if (/^how (it was )?verified\b/i.test(title)) target = "v";
      else if (/^not verified\b/i.test(title)) {
        target = "n";
        reason = title.replace(/^not verified\s*[-—–:]?\s*/i, "").trim();
      } else target = undefined;
      if (target) seen = true;
    } else if (target) buf.push(line);
  }
  flush(reason);
  const status = !seen ? "none" : notVerified.length ? "not-verified" : "verified";
  return { status, verified, notVerified, checksUrl: `${prUrl}/checks` };
}
