import { describe, expect, it } from "vitest";
import { parseIntent, type Intent } from "./intents.js";

const take: Intent = { kind: "default" };
const later: Intent = { kind: "later" };
const undo: Intent = { kind: "undo" };
const repeat: Intent = { kind: "repeat" };
const none: Intent = { kind: "none" };

describe("parseIntent", () => {
  it.each([
    "take the default", "take default", "default", "Default.", "yes do it", "Yes, do it!", "yes", "yeah", "yep",
    "um take the default please", "uh yes do it", "okay take the default", "ok yes", "please take the default",
    "go with the default", "use the default", "do it", "go ahead", "yes please", "TAKE THE DEFAULT",
  ])("%s -> take default", (said) => expect(parseIntent(said)).toEqual(take));

  it.each([
    "later", "skip", "next", "Later.", "not now", "snooze", "ask me later", "um later", "uh skip it", "okay next", "skip this one", "next one please", "remind me later",
  ])("%s -> later", (said) => expect(parseIntent(said)).toEqual(later));

  it.each(["undo", "undo that", "um undo", "cancel that", "take it back", "undo it please"])("%s -> undo", (said) =>
    expect(parseIntent(said)).toEqual(undo),
  );

  it.each(["read it again", "repeat", "say that again", "read that again", "uh read it again please", "say it again", "again", "repeat that"])(
    "%s -> read it again",
    (said) => expect(parseIntent(said)).toEqual(repeat),
  );

  it.each([
    ["answer go with the cheaper one", "go with the cheaper one"],
    ["Answer: use Postgres.", "use Postgres"],
    ["um answer ship it on Friday", "ship it on Friday"],
    ["my answer is keep the old name", "keep the old name"],
    ["answer yes but only for staging", "yes but only for staging"],
    ["reply tell them tomorrow", "tell them tomorrow"],
  ])("%s -> answer", (said, text) => expect(parseIntent(said)).toEqual({ kind: "answer", text }));

  it.each([
    "", "   ", "um", "uh huh", "hello there", "what is the weather", "no default", "next week we should talk", "answer", "answer please",
    "maybe", "yes but", "I do not know", "later today I will decide",
  ])("%j -> none", (said) => expect(parseIntent(said)).toEqual(none));
});
