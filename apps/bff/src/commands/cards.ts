import { randomUUID } from "node:crypto";
import type { Channel, TapCard } from "@founderos/contract";

export type StoredCard = { id: string; card: TapCard; user: string; channel: Channel };

export type CardStore = {
  /** Keeps a card the BFF just issued for `user` and returns its id. */
  issue(card: TapCard, user: string, channel: Channel, now: number): string;
  peek(id: string): StoredCard | undefined;
  /** Removes and returns the card. The second call for the same id gets undefined: that is what makes a card single use. */
  take(id: string): StoredCard | undefined;
  size(): number;
};

export const MAX_CARDS = 200;

/** Cards live in memory only: a BFF restart voids every open card, which is the safe direction. Bounded: expired cards go first, then the oldest. */
export function createCardStore(max: number = MAX_CARDS): CardStore {
  const cards = new Map<string, StoredCard>();
  return {
    issue(card, user, channel, now) {
      for (const [id, c] of cards) if (Date.parse(c.card.pins.expiresAt) <= now) cards.delete(id);
      while (cards.size >= max) {
        const oldest = cards.keys().next().value;
        if (oldest === undefined) break;
        cards.delete(oldest);
      }
      const id = randomUUID();
      cards.set(id, { id, card, user, channel });
      return id;
    },
    peek: (id) => cards.get(id),
    take(id) {
      const c = cards.get(id);
      cards.delete(id);
      return c;
    },
    size: () => cards.size,
  };
}
