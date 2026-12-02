export type Vapid = { publicKey: string; privateKey: string; subject: string };

/** VAPID keys come only from the BFF environment. Missing or partial means push is off, never a crash. */
export function loadVapid(env: Record<string, string | undefined>): Vapid | undefined {
  const publicKey = env.VAPID_PUBLIC_KEY?.trim();
  const privateKey = env.VAPID_PRIVATE_KEY?.trim();
  const subject = env.VAPID_SUBJECT?.trim();
  if (!publicKey || !privateKey || !subject) return undefined;
  return { publicKey, privateKey, subject };
}
