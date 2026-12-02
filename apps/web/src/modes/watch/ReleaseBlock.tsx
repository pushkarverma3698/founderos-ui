import { useState } from "react";
import { CommandResultSchema, releaseText, type Project, type TapCard } from "@founderos/contract";
import { url } from "../../base.js";
import { ConfirmCard } from "../../components/ConfirmCard.js";

/** One release line for a project with a beta branch. "Merge now" asks the merge-pr command for a card: nothing merges until the confirm tap. */
export function ReleaseBlock({ project }: { project: Project }) {
  const [card, setCard] = useState<{ card: TapCard; cardId: string }>();
  const [error, setError] = useState<string>();
  const { release } = project;
  if (!release) return null;
  const pr = release.promotionPr;

  async function ask(): Promise<void> {
    if (!pr) return;
    setError(undefined);
    try {
      const res = await fetch(url("/api/commands"), {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ id: "merge-pr", args: { projectId: project.id, pr: pr.number }, channel: "button" }),
      });
      const body: unknown = await res.json();
      const r = CommandResultSchema.safeParse(body);
      if (r.success && r.data.status === "needs_tap" && r.data.cardId) setCard({ card: r.data.card, cardId: r.data.cardId });
      else setError(typeof body === "object" && body !== null && "error" in body ? String(body.error) : "That did not work");
    } catch {
      setError("The server did not answer");
    }
  }

  return (
    <>
      <h3>Release</h3>
      <p className="wsheet__release" data-testid="release-line">{releaseText(release)}</p>
      {pr && (
        <p className="wsheet__release-actions">
          <a href={pr.url} target="_blank" rel="noreferrer" data-testid="release-pr">Promotion #{pr.number}</a>
          {!card && <button type="button" className="wsheet__merge" data-testid="merge-now" onClick={() => void ask()}>Merge now</button>}
        </p>
      )}
      {error && <p className="wsheet__none" data-testid="release-error">{error}</p>}
      {card && <ConfirmCard card={card.card} cardId={card.cardId} />}
    </>
  );
}
