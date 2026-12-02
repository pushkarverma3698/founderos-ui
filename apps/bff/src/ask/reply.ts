import { ModelReplySchema, type ModelReply } from "@founderos/contract";

/** At most `n` sentences, so a long answer never becomes a long speech. */
export function limitSentences(text: string, n = 3): string {
  const parts = text.trim().match(/[^.!?]+[.!?]+(?:\s|$)|[^.!?]+$/g) ?? [];
  return parts.slice(0, n).join("").trim();
}

const asObject = (v: unknown): unknown => {
  if (typeof v !== "string") return v;
  const body = v.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  try {
    return JSON.parse(body);
  } catch {
    // allow-failopen: model text that is not JSON is spoken as plain text instead of dropped
    return undefined;
  }
};

/**
 * `claude -p --output-format json` prints one envelope. The structured reply is in `structured_output`, or as JSON text in `result`.
 * Plain text in `result` is still an answer: it is spoken as is, with no confirm and no background task.
 */
export function parseEnvelope(stdout: string): ModelReply | undefined {
  const env = asObject(stdout);
  if (typeof env !== "object" || env === null) return stdout.trim() ? { say: limitSentences(stdout) } : undefined;
  const e = env as { structured_output?: unknown; result?: unknown; is_error?: unknown };
  if (e.is_error === true) return undefined;
  const direct = ModelReplySchema.safeParse(e.structured_output ?? asObject(e.result));
  if (direct.success) return { ...direct.data, say: limitSentences(direct.data.say) };
  return typeof e.result === "string" && e.result.trim() ? { say: limitSentences(e.result) } : undefined;
}
