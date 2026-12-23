import type { Decision } from "@founderos/contract";
import { linkHref, waitedText } from "./describe.js";

/** A to-do only he can do: numbered steps, the one link, where a key goes. No input, so no secret is ever typed here. */
export function TodoBody({ card, now }: { card: Decision; now: number }) {
  const steps = card.steps?.length ? card.steps : [card.question];
  const href = linkHref(card);
  return (
    <div className="decide__todo" data-testid="todo">
      <p className="home__detail" data-testid="card-meta">
        To do · {card.projectId} · {card.taskId} · waiting {waitedText(card.askedAt, now)}
      </p>
      <ol className="decide__steps" data-testid="todo-steps">
        {steps.map((s, i) => <li key={i}>{s}</li>)}
      </ol>
      {card.default && <p className="home__detail" data-testid="card-default">If you do nothing: {card.default}</p>}
      {card.where && (
        <p className="home__detail" data-testid="todo-where">Goes in: <code>{card.where}</code> (never in this app)</p>
      )}
      {href && (
        <p className="home__detail">
          <a data-testid="todo-link" href={href} target="_blank" rel="noreferrer noopener">Open the link</a>
        </p>
      )}
    </div>
  );
}
