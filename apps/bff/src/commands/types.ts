import type { Deps } from "../routes/deps.js";
import { InvalidInputError, NotImplementedError } from "../adapters/types.js";

/** What every handler returns. The HTTP routes and POST /api/commands both map it the same way. */
export type Fail = { ok: false; status: 400 | 403 | 404 | 409 | 410 | 501; error: string };
export type Out = { ok: true; data: Record<string, unknown>; status?: 200 | 201; replay?: true } | Fail;
export type Handler<A> = (deps: Deps, args: A) => Promise<Out>;

export const fine = (data: Record<string, unknown>, status?: 201): Out => ({ ok: true, data, ...(status ? { status } : {}) });
export const refuse = (status: Fail["status"], error: string): Fail => ({ ok: false, status, error });

/** The founder's own mistakes (unknown project, bad name) are 400s; a missing feature is 501. */
export async function guard(fn: () => Promise<Out>): Promise<Out> {
  try {
    return await fn();
  } catch (err) {
    if (err instanceof InvalidInputError) return refuse(400, err.message);
    if (err instanceof NotImplementedError) return refuse(501, err.message);
    throw err;
  }
}
