import { mkdirSync, readFileSync } from "node:fs";
import { rename, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

/** Per user, the last time he marked the brief seen. Epoch-free ISO strings; with no file it lives in memory. */
export type SeenStore = {
  get(user: string): string | undefined;
  set(user: string, at: string): void;
  flush(): Promise<void>;
};

export function createSeenStore(file?: string): SeenStore {
  let data: Record<string, string> = {};
  if (file) {
    try {
      data = JSON.parse(readFileSync(file, "utf8")) as Record<string, string>;
    } catch {
      // allow-failopen: no file yet means nothing was ever marked seen; the next mark writes it
      data = {};
    }
  }
  let chain: Promise<void> = Promise.resolve();
  let counter = 0;
  return {
    get: (user) => data[user],
    set(user, at) {
      data[user] = at;
      if (!file) return;
      const body = JSON.stringify(data, null, 2);
      const tmp = `${file}.${process.pid}.${counter++}.tmp`;
      chain = chain
        .then(async () => {
          mkdirSync(dirname(file), { recursive: true });
          await writeFile(tmp, body);
          await rename(tmp, file);
        })
        .catch((err) => {
          // allow-failopen: the mark stays in memory; only a restart would forget it
          console.error(`seen: ${String(err)}`);
        });
    },
    flush: () => chain,
  };
}
