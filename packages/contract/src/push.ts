import { z } from "zod";

/** The browser's PushSubscription.toJSON(), as the BFF stores it. */
export const PushSubscriptionSchema = z.object({
  endpoint: z.string().url(),
  keys: z.object({ p256dh: z.string().min(1), auth: z.string().min(1) }),
});
export type PushSubscription = z.infer<typeof PushSubscriptionSchema>;

/** GET /api/push/key: `enabled: false` means the BFF has no VAPID keys and the app hides the switch. */
export const PushKeySchema = z.discriminatedUnion("enabled", [
  z.object({ enabled: z.literal(true), publicKey: z.string() }),
  z.object({ enabled: z.literal(false) }),
]);
export type PushKey = z.infer<typeof PushKeySchema>;

/** What the service worker receives: one digest per push, with where a tap goes. */
export const PushPayloadSchema = z.object({
  title: z.string(),
  body: z.string(),
  url: z.string(),
  ids: z.array(z.string()),
});
export type PushPayload = z.infer<typeof PushPayloadSchema>;

/** POST /api/push/opened: the tap that stops the Telegram fallback. */
export const PushOpenedBodySchema = z.object({ ids: z.array(z.string()).min(1) });
export type PushOpenedBody = z.infer<typeof PushOpenedBodySchema>;
