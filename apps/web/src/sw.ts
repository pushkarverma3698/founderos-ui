import { assetsIn, kindOf, parsePush, targetUrl } from "./sw-logic.js";

// Minimal service worker typings: tsconfig has the DOM lib, not WebWorker.
type Waitable = { waitUntil(p: Promise<unknown>): void };
type PushEv = Waitable & { data: { text(): string } | null };
type ClickEv = Waitable & { notification: { close(): void; data: { url: string; ids: string[] } } };
type FetchEv = Waitable & { request: Request; respondWith(r: Promise<Response>): void };
type Scope = {
  registration: { showNotification(title: string, o: object): Promise<void>; scope: string };
  skipWaiting(): Promise<void>;
  addEventListener(type: "install" | "activate", fn: (e: Waitable) => void): void;
  addEventListener(type: "fetch", fn: (e: FetchEv) => void): void;
  clients: { openWindow(url: string): Promise<unknown>; claim(): Promise<void> };
  location: { origin: string };
  addEventListener(type: "push", fn: (e: PushEv) => void): void;
  addEventListener(type: "notificationclick", fn: (e: ClickEv) => void): void;
};
declare const self: Scope;
const sw = self;
const scope = new URL(sw.registration.scope).pathname; // "/" or "/demo/": everything below is under it
const CACHE = `founderos-shell-v1:${scope}`;

/** Network first, so online is always fresh; the last copy answers offline. Nothing is ever answered from cache while online. */
async function networkFirst(req: Request, fallbackPage?: string): Promise<Response> {
  const cache = await caches.open(CACHE);
  try {
    const res = await fetch(req);
    if (res.ok) await cache.put(req, res.clone());
    return res;
  } catch (err) {
    const hit = (await cache.match(req, { ignoreSearch: true })) ?? (fallbackPage ? await cache.match(fallbackPage) : undefined);
    if (hit) return hit;
    throw err;
  }
}

async function cacheFirst(req: Request): Promise<Response> {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok) await cache.put(req, res.clone());
  return res;
}

/** Keep the shell (the page and its hashed files) at install, so the first offline open works. */
async function precache(): Promise<void> {
  const cache = await caches.open(CACHE);
  const page = await fetch(scope);
  const html = await page.clone().text();
  await cache.put(scope, page);
  await Promise.all(assetsIn(html, scope).map((p) => cache.add(p)));
}

sw.addEventListener("install", (event) => {
  event.waitUntil(precache().catch(() => undefined).then(() => sw.skipWaiting())); // allow-failopen: no precache only means the shell is cached on first use instead
});
sw.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith("founderos-shell-") && k !== CACHE && k.endsWith(`:${scope}`)) await caches.delete(k);
    await sw.clients.claim();
  })());
});
sw.addEventListener("fetch", (event) => {
  const req = event.request;
  const u = new URL(req.url);
  if (u.origin !== sw.location.origin) return;
  const kind = kindOf(req.method, req.mode, u.pathname, scope);
  if (kind === "api" || kind === "other") event.respondWith(networkFirst(req));
  else if (kind === "page") event.respondWith(networkFirst(req, scope));
  else if (kind === "asset") event.respondWith(cacheFirst(req));
});

sw.addEventListener("push", (event) => {
  const p = parsePush(event.data?.text());
  event.waitUntil(
    sw.registration.showNotification(p.title, {
      body: p.body,
      icon: "/icon-192.png",
      badge: "/icon-192.png",
      tag: "founderos", // a new digest replaces the last, never stacks
      data: { url: targetUrl(p.url, sw.location.origin), ids: p.ids },
    }),
  );
});

sw.addEventListener("notificationclick", (event) => {
  const { url, ids } = event.notification.data;
  event.notification.close();
  // Tell the BFF the push was opened so it skips the Telegram fallback, then open the page.
  const told = ids.length
    ? fetch(`${scope}api/push/opened`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ids }) }).catch(() => undefined) // allow-failopen: worst case one extra Telegram message
    : Promise.resolve();
  event.waitUntil(Promise.all([told, sw.clients.openWindow(url)]));
});
