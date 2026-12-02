import webpush from "web-push";
import type { PushPayload, PushSubscription } from "@founderos/contract";
import type { Vapid } from "./vapid.js";

/** `gone` = the push service says the subscription is dead (404/410): drop it. */
export type PushResult = "sent" | "gone";
export type PushSender = (sub: PushSubscription, payload: PushPayload) => Promise<PushResult>;

export function createWebPushSender(vapid: Vapid): PushSender {
  webpush.setVapidDetails(vapid.subject, vapid.publicKey, vapid.privateKey); // throws on a malformed key
  return async (sub, payload) => {
    try {
      await webpush.sendNotification(sub, JSON.stringify(payload), { TTL: 3600 });
      return "sent";
    } catch (err) {
      const status = (err as { statusCode?: number }).statusCode;
      if (status === 404 || status === 410) return "gone";
      throw err;
    }
  };
}
