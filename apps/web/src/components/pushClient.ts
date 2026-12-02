import { PushKeySchema } from "@founderos/contract";
import { url } from "../base.js";

export type PushState = "hidden" | "install" | "ask" | "on" | "blocked";

const post = (path: string, body: unknown) =>
  fetch(url(path), { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

export function registerServiceWorker(): void {
  if ("serviceWorker" in navigator) navigator.serviceWorker.register(url("/sw.js")).catch(() => undefined); // allow-failopen: no worker only means no push; the app works
}

function urlBase64ToBytes(b64: string): Uint8Array<ArrayBuffer> {
  const raw = atob(b64.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(b64.length / 4) * 4, "="));
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

const standalone = () => window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent);

/** What the switch should show. iPhone only gets Web Push once the app is on the Home Screen. */
export async function pushState(): Promise<PushState> {
  const key = await fetch(url("/api/push/key")).then((r) => r.json()).then((b) => PushKeySchema.parse(b), () => undefined);
  if (!key?.enabled) return "hidden";
  if (isIos() && !standalone()) return "install";
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return "hidden";
  if (Notification.permission === "denied") return "blocked";
  const reg = await navigator.serviceWorker.ready;
  return Notification.permission === "granted" && (await reg.pushManager.getSubscription()) ? "on" : "ask";
}

export async function enablePush(): Promise<PushState> {
  const key = PushKeySchema.parse(await (await fetch(url("/api/push/key"))).json());
  if (!key.enabled) return "hidden";
  if ((await Notification.requestPermission()) !== "granted") return "blocked";
  const reg = await navigator.serviceWorker.ready;
  const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToBytes(key.publicKey) }));
  const res = await post("/api/push/subscribe", sub.toJSON());
  return res.ok ? "on" : "ask";
}
