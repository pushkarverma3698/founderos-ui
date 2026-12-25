import { describe, expect, it } from "vitest";
import { isTodo, linkOf, redact, stepsOf, todoFields, whereOf } from "./todo.js";
import { toDecision } from "./decisions.js";

describe("T-53 to-do classification", () => {
  it("an instruction is a to-do, a question is not", () => {
    expect(isTodo("Add a new Apify token. Put it in ~/.config/jobs/apify.env.", "")).toBe(true);
    expect(isTodo("Turn on the Mac and keep it awake.", "")).toBe(true);
    expect(isTodo("Delete the main branch?", "")).toBe(false);
    expect(isTodo("Which plan should it use?", "")).toBe(false);
  });
  it("context first, then the instruction, is still a to-do; a question anywhere is not", () => {
    expect(isTodo("The token is rejected. Make a new token in the console, put it on the server, and restart.", "")).toBe(true);
    expect(isTodo("Billing failed or the limit is reached. Fix the billing in GitHub.", "")).toBe(true);
    expect(isTodo("The dev server has no data. Add it there, or give the build access?", "")).toBe(false);
    expect(isTodo("The build is red. Nothing else waits.", "")).toBe(false);
    expect(isTodo("Open https://example.invalid/a?b=1 and add the record.", "")).toBe(true);
    expect(isTodo("Approve the rename to quill-api.", "")).toBe(false);
  });
  it("reads Where: and Link: lines from the notes, and nothing else there", () => {
    const notes = "Files: src/tools/apify.ts\nWhere: `~/.config/jobs/apify.env`\nLink: https://example.invalid/tokens";
    expect(todoFields("Make a new token in the console. Put it on the server.", notes)).toMatchObject({ url: "https://example.invalid/tokens", where: "~/.config/jobs/apify.env" });
    const f = todoFields("Make a new token. Put it on the server.", "Files: src/tools/apify.ts, /etc/x.conf");
    expect(f.where).toBeUndefined();
    expect(f.url).toBeUndefined();
  });
  it("a to-do's title is redacted too", () => {
    const tok = "ghp_abcdefghijklmnopqrstuvwxyz0123";
    const row = { task: "T-3", title: `Rotate ${tok}`, status: "Blocked", asked: "2026-12-05T08:00Z", reversible: "yes", default: "", notes: "", blocker: "needs founder: Make a new token. Put it in ~/.config/x/y.env." };
    const d = toDecision("jobs", row, Date.parse("2026-12-07T00:00:00Z"));
    expect(d?.kind).toBe("todo");
    expect(d?.title).not.toContain(tok);
  });
  it("an explicit kind=todo marker wins, in the blocker or the notes", () => {
    expect(isTodo("kind=todo Which of these?", "")).toBe(true);
    expect(isTodo("Which of these?", "Why: x\nkind=todo")).toBe(true);
  });
  it("steps are sentences, at most 5", () => {
    expect(stepsOf("Open the page. Click New. Copy the value.")).toEqual(["Open the page.", "Click New.", "Copy the value."]);
    const s = stepsOf("One. Two. Three. Four. Five. Six. Seven.");
    expect(s).toHaveLength(5);
    expect(s[4]).toBe("Five. Six. Seven.");
  });
  it("takes the first link and drops trailing punctuation; none is fine", () => {
    expect(linkOf("Go to https://example.invalid/keys/new. Then https://other.invalid")).toBe("https://example.invalid/keys/new");
    expect(linkOf("No link here")).toBeUndefined();
  });
  it("a named service with no link in the text gets its public page", () => {
    expect(linkOf("Billing failed. Fix the billing in GitHub.")).toBe("https://github.com/settings/billing");
    expect(linkOf("Make a new token in the Apify console.")).toBe("https://console.apify.com/settings/integrations");
    expect(linkOf("Put an access key for the AWS account on the server.")).toBe("https://console.aws.amazon.com/");
    expect(linkOf("Go to https://example.invalid/x, not AWS.")).toBe("https://example.invalid/x");
    expect(linkOf("Add a read-only GitHub token to the repo's CI settings.")).toBe("https://github.com/settings/personal-access-tokens");
  });
  it("names where a key goes", () => {
    expect(whereOf("Put it in ~/.config/jobs/apify.env as APIFY_TOKEN.")).toBe("~/.config/jobs/apify.env");
    expect(whereOf("Run `tracker unblock T-9` after.")).toBe("tracker unblock T-9");
    expect(whereOf("Open https://example.invalid/a/b and click.")).toBeUndefined();
  });
  it("never carries a token-shaped value", () => {
    const secret = "sk-abcdefghijklmnopqrstuvwxyz0123456789";
    expect(redact(`Use ${secret} here`)).not.toContain(secret);
    const f = todoFields(`Put the key ${secret} in ~/.config/x/y.env. Done.`);
    expect(JSON.stringify(f)).not.toContain(secret);
    expect(redact("See https://example.invalid/docs/getting-started")).toContain("https://example.invalid/docs/getting-started");
    const longSlug = "https://example.invalid/en/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens";
    expect(redact(`See ${longSlug}`)).toBe(`See ${longSlug}`);
    expect(redact("Go to https://u:p@ss@example.invalid/a")).toBe("Go to https://example.invalid/a");
    expect(redact("Set postgres://admin:s3cretpw@db.invalid/app in the env.")).toBe("Set postgres://db.invalid/app in the env.");
  });
  it("T-80 strips query values from the link and the steps", () => {
    const secret = "hunter2hunter2";
    const f = todoFields(`Open https://example.invalid/setup?token=${secret}&x=1#key=${secret} and paste the key. Done.`);
    expect(f.url).toBe("https://example.invalid/setup");
    expect(JSON.stringify(f)).not.toContain(secret);
    expect(f.steps?.[0]).toContain("https://example.invalid/setup and paste");
    const n = todoFields("Make a token.", `Link: https://example.invalid/t?access_token=${secret}`);
    expect(n.url).toBe("https://example.invalid/t");
    expect(redact(`Go to https://u:${secret}@example.invalid/a.`)).toBe("Go to https://example.invalid/a.");
  });
  it("T-80 redacts a secret-shaped value in a URL path", () => {
    const key = "AKIAIOSFODNN7EXAMPLE";
    const long = "a".repeat(40);
    const f = todoFields(`Open https://example.invalid/keys/${key}/edit and https://example.invalid/k/${long}. Done.`);
    expect(JSON.stringify(f)).not.toContain(key);
    expect(JSON.stringify(f)).not.toContain(long);
    expect(f.url).toBe("https://example.invalid/keys/hidden/edit");
    expect(redact("See https://example.invalid/keys/sk-abcdefghijklmnop")).not.toContain("sk-abcdef");
  });
  it("T-80 links the named service, not a loose word", () => {
    expect(linkOf("Update the meta description in the Vercel settings.")).toBe("https://vercel.com/dashboard");
    expect(linkOf("Add the app in Meta Developers.")).toBe("https://developers.facebook.com/apps/");
    expect(linkOf("Connect WhatsApp.")).toBe("https://developers.facebook.com/apps/");
    expect(linkOf("Fix the meta tags.")).toBeUndefined();
  });
  it("T-80 a choice with ' or ' between two actions is not a to-do", () => {
    expect(isTodo("Keep the old runner or move to the new one", "")).toBe(false);
    expect(isTodo("Make a token or ask for one", "")).toBe(false);
    expect(isTodo("Open the page or the app. Paste the key.", "")).toBe(true);
    expect(isTodo("Paste the error log or test output into the issue.", "")).toBe(true);
    expect(isTodo("Add the key or log file to the env.", "")).toBe(true);
    expect(isTodo("Keep the old runner or move to the new one. Add the key to the env file.", "")).toBe(true);
  });
  it("hides a real-shaped AWS access key id (no separator) in steps, title and where", () => {
    for (const id of ["AKIAIOSFODNN7EXAMPLE", "ASIAIOSFODNN7EXAMPLE"]) {
      const row = { task: "T-4", title: `Rotate ${id}`, status: "Blocked", asked: "2026-12-05T08:00Z", reversible: "yes", default: "", notes: "", blocker: `needs founder: Delete the key ${id}. Put the new one in \`${id}\`.` };
      const d = toDecision("jobs", row, Date.parse("2026-12-07T00:00:00Z"));
      expect(d?.kind).toBe("todo");
      expect(d?.title).not.toContain(id);
      expect(JSON.stringify(d?.steps)).not.toContain(id);
      expect(d?.where).toBe("[hidden]");
      expect(d?.title).toBe("Rotate [hidden]");
      expect(redact(`key ${id}.`)).toBe("key [hidden].");
      expect(redact(`remove ${id}_old and old_${id}`)).toBe("remove [hidden]_old and old_[hidden]");
      expect(redact("AKIA_abcdefghijkl")).toBe("[hidden]");
      expect(redact(`KEY${id}`)).toBe("KEY[hidden]");
    }
  });
  it("toDecision builds a todo row with steps, link and where", () => {
    const row = { task: "T-9", title: "New token", status: "Blocked", asked: "2026-12-05T08:00Z", reversible: "yes", default: "", notes: "", blocker: "needs founder: Make a token at https://example.invalid/tokens. Put it in ~/.config/jobs/apify.env." };
    const d = toDecision("jobs", row, Date.parse("2026-12-07T00:00:00Z"));
    expect(d).toMatchObject({ kind: "todo", url: "https://example.invalid/tokens", where: "~/.config/jobs/apify.env" });
    expect(d?.steps).toHaveLength(2);
  });
});
