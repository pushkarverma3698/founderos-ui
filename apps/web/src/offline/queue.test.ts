import { describe, expect, it } from "vitest";
import { OfflineError, createQueue, type QueuedAction, type Store } from "./queue.js";

function memory(): Store & { rows: QueuedAction[] } {
  const rows: QueuedAction[] = [];
  return {
    rows,
    all: async () => [...rows],
    add: async (a) => void rows.push(a),
    remove: async (k) => void rows.splice(rows.findIndex((r) => r.key === k), 1),
  };
}
const item = (key: string, id = key): QueuedAction => ({ key, id, path: "answer", at: 0 });

describe("offline answer queue", () => {
  it("sends in order, each once, and empties", async () => {
    const store = memory();
    const seen: string[] = [];
    const q = createQueue(store, async (a) => (seen.push(a.key), 200));
    await q.enqueue(item("a"));
    await q.enqueue(item("b"));
    expect(await q.flush()).toBe(2);
    expect(seen).toEqual(["a", "b"]);
    expect(store.rows).toEqual([]);
    expect(await q.flush()).toBe(0);
  });

  it("stops at no signal and keeps order for the next try", async () => {
    const store = memory();
    let online = false;
    const seen: string[] = [];
    const q = createQueue(store, async (a) => {
      if (!online) throw new OfflineError();
      seen.push(a.key);
      return 200;
    });
    await q.enqueue(item("a"));
    await q.enqueue(item("b"));
    expect(await q.flush()).toBe(0);
    expect(store.rows.map((r) => r.key)).toEqual(["a", "b"]);
    online = true;
    expect(await q.flush()).toBe(2);
    expect(seen).toEqual(["a", "b"]);
  });

  it("a 5xx keeps the item and does not skip ahead; a 409 drops it", async () => {
    const store = memory();
    const codes: Record<string, number> = { a: 503, b: 200 };
    const seen: string[] = [];
    const q = createQueue(store, async (a) => (seen.push(a.key), codes[a.key] ?? 200));
    await q.enqueue(item("a"));
    await q.enqueue(item("b"));
    expect(await q.flush()).toBe(0);
    expect(seen).toEqual(["a"]);
    codes.a = 409;
    expect(await q.flush()).toBe(1);
    expect(store.rows).toEqual([]);
  });

  it("overlapping flushes send once", async () => {
    const store = memory();
    let calls = 0;
    const q = createQueue(store, async () => (calls++, 200));
    await q.enqueue(item("a"));
    await Promise.all([q.flush(), q.flush()]);
    expect(calls).toBe(1);
  });
});
