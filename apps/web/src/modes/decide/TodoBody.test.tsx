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
    const html = renderToStaticMarkup(<TodoBody card={card} />);
    expect(html).toContain("<ol");
    expect(html).toContain("Make a key.");
    expect(html).toContain("~/.config/p/k.env");
    expect(html).toContain('href="https://example.invalid/k"');
    expect(html).not.toContain("<input");
  });
  it("a to-do has no swipe or voice shortcut", () => expect(isGated(card)).toBe(true));
});
