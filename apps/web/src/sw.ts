import { parsePush, targetUrl } from "./sw-logic.js";

// Minimal service worker typings: tsconfig has the DOM lib, not WebWorker.
type Waitable = { waitUntil(p: Promise<unknown>): void };
type PushEv = Waitable & { data: { text(): string } | null };
type ClickEv = Waitable & { notification: { close(): void; data: { url: string; ids: string[] } } };
type Scope = {
  registration: { showNotification(title: string, o: object): Promise<void> };
  clients: { openWindow(url: string): Promise<unknown> };
  location: { origin: string };
  addEventListener(type: "push", fn: (e: PushEv) => void): void;
  addEventListener(type: "notificationclick", fn: (e: ClickEv) => void): void;
};
declare const self: Scope;
const sw = self;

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
    ? fetch("/api/push/opened", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ids }) }).catch(() => undefined) // allow-failopen: worst case one extra Telegram message
    : Promise.resolve();
  event.waitUntil(Promise.all([told, sw.clients.openWindow(url)]));
});
