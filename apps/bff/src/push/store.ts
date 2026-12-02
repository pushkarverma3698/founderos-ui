import { mkdirSync, readFileSync } from "node:fs";
import { rename, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

/** A small JSON file with atomic writes; with no file it lives in memory. Same pattern as seen.ts. */
export type JsonFile<T> = { get(): T; set(value: T): void; flush(): Promise<void> };

export function createJsonFile<T>(file: string | undefined, empty: () => T, label: string): JsonFile<T> {
  let data: T = empty();
  if (file) {
    try {
      data = JSON.parse(readFileSync(file, "utf8")) as T;
    } catch {
      // allow-failopen: no file yet means nothing was stored; the first write creates it
      data = empty();
    }
  }
  let chain: Promise<void> = Promise.resolve();
  let counter = 0;
  return {
    get: () => data,
    set(value) {
      data = value;
      if (!file) return;
      const body = JSON.stringify(value, null, 2);
      const tmp = `${file}.${process.pid}.${counter++}.tmp`;
      chain = chain
        .then(async () => {
          mkdirSync(dirname(file), { recursive: true });
          await writeFile(tmp, body);
          await rename(tmp, file);
        })
        .catch((err) => {
          // allow-failopen: the value stays in memory; only a restart would forget it
          console.error(`${label}: ${String(err)}`);
        });
    },
    flush: () => chain,
  };
}
