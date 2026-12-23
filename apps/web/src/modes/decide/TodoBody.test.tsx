import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { Decision } from "@founderos/contract";
import { TodoBody } from "./TodoBody.js";
import { isGated } from "./describe.js";

const card: Decision = {
  id: "p:T-1", projectId: "p", taskId: "T-1", title: "Key", question: "Put the key in ~/.config/p/k.env.", default: "", reason: "other", reversible: true,
  askedAt: "2026-12-01T00:00:00.000Z", status: "waiting", kind: "todo", steps: ["Make a key.", "Put it in ~/.config/p/k.env."], where: "~/.config/p/k.env", url: "https://example.invalid/k",
};

describe("TodoBody", () => {
  it("shows numbered steps, where it goes, the link and no input", () => {
    const html = renderToStaticMarkup(<TodoBody card={card} now={Date.parse("2026-12-01T02:00:00Z")} />);
    expect(html).toContain("<ol");
    expect(html).toContain("Make a key.");
    expect(html).toContain("~/.config/p/k.env");
    expect(html).toContain('href="https://example.invalid/k"');
    expect(html).not.toContain("<input");
    expect(html).toContain("waiting 2 h");
    expect(html).not.toContain("If you do nothing");
  });
  it("names what happens if he does nothing when the row has a default", () => {
    const html = renderToStaticMarkup(<TodoBody card={{ ...card, default: "It stays open." }} now={Date.parse("2026-12-01T02:00:00Z")} />);
    expect(html).toContain("If you do nothing: It stays open.");
  });
  it("a to-do has no swipe or voice shortcut", () => expect(isGated(card)).toBe(true));
});
