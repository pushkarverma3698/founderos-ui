import type { Decision } from "@founderos/contract";
import { redact } from "./urlclean.js";

/** Verbs that open an instruction ("Add the key to ...") rather than a question. Approve / confirm / accept are left out: they ask for a yes, which "Take default" answers. */
const ACTION_VERBS = new Set([
  "make", "add", "put", "run", "delete", "give", "turn", "point", "pay", "sign", "create", "open", "set", "install", "log", "login", "connect", "disconnect",
  "enable", "disable", "switch", "send", "share", "buy", "register", "generate", "rotate", "paste", "save", "write", "get", "grant", "invite", "click",
  "go", "restore", "start", "stop", "remove", "update", "upload", "download", "plug", "test", "reply", "call", "meet", "book", "check",
  "fix", "renew", "allow", "verify", "top", "raise", "move", "keep", "replace", "reset", "change",
]);

const EXPLICIT = /\bkind=todo\b/i;
const URL_RE = /https?:\/\/[^\s)>\]"'`]+/i;
export { redact };

/** Verbs that can follow "or" to offer a second action ("Keep X or move to Y"): such a sentence is a choice, not one instruction. */
const CHOICE_VERBS = new Set([...ACTION_VERBS, "ask", "use", "wait", "skip", "leave", "stay", "try", "pick", "choose", "drop", "cancel"]);
/** "log in or sign up" is one action (the page offers both), not a choice. */
const FIXED_PAIR = /\b(?:log|sign)[\s-]?(?:in|up)(?:,\s*|\s+)(?:and\/or|or|\/)\s+(?:log|sign)[\s-]?(?:in|up)\b/gi;
const isChoice = (sentence: string): boolean => {
  // "or <verb> <to|the|a|for|...>" is a second action; "or log file" / "or test output" is a second object of one action.
  const m = /\bor\s+(?:(?:please|just|else|instead|simply|maybe|rather|then|also|even|only)\s+)*([a-z]+)\s+(the|a|an|to|for|it|them|one|on|with|up|back|over|until|in|this|that|your|off|out|down|into)\b/i.exec(sentence.replace(FIXED_PAIR, "sign in"));
  return m !== null && CHOICE_VERBS.has(m[1].toLowerCase());
};

/** True for an explicit `kind=todo` marker, or a blocker that asks nothing and has a sentence that is an instruction ("Apify rejects the token. Make a new one ..."). */
export function isTodo(blocker: string, notes: string): boolean {
  if (EXPLICIT.test(blocker) || EXPLICIT.test(notes)) return true;
  const text = blocker.replace(EXPLICIT, "").replace(new RegExp(URL_RE.source, "gi"), " ").trim();
  if (!text || text.includes("?")) return false;
  return text.split(/(?<=[.!;:])\s+/).some((s) => {
    if (isChoice(s)) return false;
    const first = /^(?:please\s+)?([a-z]+)/i.exec(s.trim())?.[1]?.toLowerCase();
    return first !== undefined && ACTION_VERBS.has(first);
  });
}

/** Sentences of the action text, at most 5; the rest folds into the last step. */
export function stepsOf(text: string): string[] {
  const parts = text.replace(EXPLICIT, "").split(/(?<=[.!;])\s+(?=[A-Z0-9`])/).map((s) => s.trim()).filter(Boolean);
  if (parts.length <= 5) return parts;
  return [...parts.slice(0, 4), parts.slice(4).join(" ")];
}

/** Public pages for services the to-dos name, used when the text carries no link. Whole service names only, most specific first; first match wins. Capitalised "Meta" links unless a word like description, tag, data or title follows (a page's meta tags); it sits last. */
const SERVICE_LINKS: ReadonlyArray<[RegExp, string]> = [
  [/\bgithub\b.*\b(?:billing|payment|spending limit)\b|\b(?:billing|payment|spending limit)\b.*\bgithub\b/i, "https://github.com/settings/billing"],
  [/\bgithub\b.*\btoken\b|\btoken\b.*\bgithub\b/i, "https://github.com/settings/personal-access-tokens"],
  [/\bapify\b/i, "https://console.apify.com/settings/integrations"],
  [/\bbotfather\b/i, "https://t.me/BotFather"],
  [/\brazorpay\b/i, "https://dashboard.razorpay.com/app/keys"],
  [/\blinkedin\b.*\bexport\b|\bexport\b.*\blinkedin\b/i, "https://www.linkedin.com/mypreferences/d/download-my-data"],
  [/\baws\b/i, "https://console.aws.amazon.com/"],
  [/\bvercel\b/i, "https://vercel.com/dashboard"],
  [/\bmeta (?:for )?(?:developers?|business|app|apps)\b|\bfacebook\b|\bwhatsapp\b/i, "https://developers.facebook.com/apps/"],
  [/\bMeta\b/, "https://developers.facebook.com/apps/"],
];
/** A page's meta tags and meta-analysis are not the company: removed (any case) before the service match. */
const META_PAGE = /\bmeta[\s-]+(?:descriptions?|tags?|keywords?|data|titles?|analy[sz]es?|analysis)\b/gi;

/** The first http(s) link, trailing punctuation removed; else the page of a service the text names. */
export function linkOf(text: string): string | undefined {
  const raw = URL_RE.exec(text)?.[0]?.replace(/[.,;:!]+$/, "");
  if (!raw) {
    const named = text.replace(META_PAGE, " ");
    return SERVICE_LINKS.find(([re]) => re.test(named))?.[1];
  }
  try {
    new URL(raw);
    return raw;
  } catch {
    return undefined;
  }
}

/** Where something goes: a backticked path or command, else the first path-like token (`~/x`, `/etc/x`, `name.env`). */
export function whereOf(text: string): string | undefined {
  const tick = /`([^`]{2,120})`/.exec(text)?.[1];
  if (tick) return tick;
  const bare = text.replace(URL_RE, " ");
  return /(?:^|\s)((?:~\/|\/|\.\/)[\w./~-]*[\w/]|[\w.-]+\.env)\b/.exec(bare)?.[1];
}

export type TodoFields = Pick<Decision, "kind" | "steps" | "url" | "where">;

/** `tracker block` keeps the ask in plain words and sends paths and links to the notes, so a to-do also reads explicit `Where:` and `Link:` lines there. Only those lines: the rest of the notes names code files, not where a key goes. */
const noteLine = (notes: string, key: string): string | undefined =>
  new RegExp(`^\\s*${key}:\\s*(.+?)\\s*$`, "im").exec(notes)?.[1]?.replace(/^`|`$/g, "");

export function todoFields(question: string, notes = ""): TodoFields {
  const safe = redact(question.replace(EXPLICIT, "").trim());
  const noted = redact(notes);
  const url = linkOf(noteLine(noted, "Link") ?? "") ?? linkOf(safe);
  const where = noteLine(noted, "Where") ?? whereOf(safe);
  return { kind: "todo", steps: stepsOf(safe), ...(url ? { url } : {}), ...(where ? { where } : {}) };
}
