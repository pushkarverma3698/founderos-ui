import { describe, expect, it } from "vitest";
import { classifyProject, classifyType, draftIdea, notesFor, titleFor } from "./classify.js";

const real = ["oplify-api", "oplify-app", "founderos-jobs", "founderos-ui", "bh-client"].map((id) => ({ id, name: id }));
const mock = [{ id: "lantern", name: "Lantern" }, { id: "harbor", name: "Harbor Billing" }, { id: "quill", name: "Quill Docs" }];

describe("classifyProject", () => {
  it("picks by whole name, alias and name word", () => {
    expect(classifyProject("founderos-jobs should skip dead listings", real)).toEqual({ projectId: "founderos-jobs", matched: true });
    expect(classifyProject("the job search needs a retry", real).projectId).toBe("founderos-jobs");
    expect(classifyProject("Oplify webhook returns 500", real).projectId).toBe("oplify-api");
    expect(classifyProject("oplify dashboard is slow", real).projectId).toBe("oplify-app");
    expect(classifyProject("Harbor invoices round wrong", mock).projectId).toBe("harbor");
    expect(classifyProject("QUILL: heading shortcuts", mock).projectId).toBe("quill");
  });
  it("a name beats a generic word; a tie keeps the earlier project", () => {
    expect(classifyProject("the app for bh-client", real).projectId).toBe("bh-client");
    expect(classifyProject("oplify", real).projectId).toBe("oplify-api");
  });
  it("no hit falls back to the first project and says so", () => {
    expect(classifyProject("buy milk", mock)).toEqual({ projectId: "lantern", matched: false });
    expect(() => classifyProject("x", [])).toThrow(/no projects/);
  });
  it("does not match inside other words", () => {
    expect(classifyProject("a quilled pen", mock).matched).toBe(false);
  });
});

describe("classifyType", () => {
  it.each([
    ["The share button crashes on tap", "bug"],
    ["Search is broken after login", "bug"],
    ["Bump the vitest dependency", "chore"],
    ["Rename the config file", "chore"],
    ["Make the list faster", "improvement"],
    ["Polish the empty state", "improvement"],
    ["Add a share button", "feature"],
    ["Offline reading list", "feature"],
  ])("%s -> %s", (text, type) => expect(classifyType(text)).toBe(type));
  it("bug wins over feature when both words appear", () => expect(classifyType("Add a fix: login fails")).toBe("bug"));
});

describe("draftIdea and notes", () => {
  it("builds the card; the title is the first sentence, one line, 80 characters at most", () => {
    const d = draftIdea("Lantern needs a share button. People ask for it.\nSecond line.", mock);
    expect(d).toMatchObject({ projectId: "lantern", type: "feature", matched: true, card: { title: "Lantern needs a share button" } });
    expect(titleFor("x".repeat(200)).length).toBe(80);
    expect(notesFor({ why: " why ", doneWhen: "done " })).toBe("Why: why\nDone when: done");
  });
});
