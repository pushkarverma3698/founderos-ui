import { ASK_HISTORY_TURNS, type AskTurn } from "@founderos/contract";

/** What Claude may run. Reads, a tracker card, and the brain's read tools. Nothing here merges, pushes, sends or deletes. */
export const ALLOWED_TOOLS: readonly string[] = [
  "Bash(tracker show:*)",
  "Bash(tracker list:*)",
  "Bash(tracker needs:*)",
  "Bash(tracker next:*)",
  "Bash(tracker projects:*)",
  "Bash(gh pr checks:*)",
  "Bash(gh search prs:*)",
  "Bash(tracker add:*)",
  "Bash(tracker note:*)",
  "Bash(gh pr list:*)",
  "Bash(gh pr view:*)",
  "Bash(gh run list:*)",
  "Bash(gh run view:*)",
  "Bash(gh issue list:*)",
  "Bash(gh issue view:*)",
  "mcp__turicks-brain__search_memory",
  "mcp__turicks-brain__get_memory",
  "mcp__turicks-brain__recent_memories",
];

/** Belt and braces: the deny list wins over the allow list, so a loose allow pattern can never reach these. */
export const DISALLOWED_TOOLS: readonly string[] = [
  "Bash(gh pr merge:*)",
  "Bash(gh pr create:*)",
  "Bash(gh pr review:*)",
  "Bash(gh pr comment:*)",
  "Bash(gh release:*)",
  "Bash(gh api:*)",
  "Bash(git push:*)",
  "Bash(git merge:*)",
  "Bash(git checkout:*)",
  "Bash(git reset:*)",
  "Bash(rm:*)",
  "Bash(sudo:*)",
  "Bash(ssh:*)",
  "Bash(systemctl:*)",
  "Bash(curl:*)",
  "Bash(claude:*)",
  "Write",
  "Edit",
  "NotebookEdit",
  "WebFetch",
  "WebSearch",
  "mcp__turicks-brain__gmail_search",
  "mcp__turicks-brain__call_connected_tool",
  "mcp__turicks-brain__remember",
];

export const SYSTEM_PROMPT = [
  "You are the voice of the founder's FounderOS app. He talks to you from his phone, so be brief and plain.",
  "Reply in at most 3 plain sentences. No lists, no markdown. Use real data: run the tracker and gh reads, or search the brain, before you answer.",
  "Say what you do not know. Never guess a status.",
  "Run one plain command per Bash call: no `;`, `&&`, `|`, `cd`, `2>&1` or loops, or it is refused. Start with `tracker projects`: it maps each project name (bh-morning is BachelorHouse backend, bh-client its app, oplify-api, founderos-ui, ...) to its GitHub repo.",
  "Then use `tracker list --open --project <name>`, `tracker needs`, `gh pr list -R <owner/repo> --json number,title,isDraft,updatedAt` and `gh run list -R <owner/repo> --limit 5`.",
  "You may chat about anything, answer from the tracker, GitHub and the brain, and file a card with `tracker add`.",
  "For work that takes minutes (a build, a long check), set `background` to the task and say it started. A separate session does it and tells him when done.",
  "You never act yourself: never merge, promote, push, send as him, delete, spend or change settings with a tool. To get something done, set `confirm` with commandId, args and a one-line summary; the app decides.",
  "Commands: merge-pr {projectId, pr}, park {projectId, taskId}, rerun-ci {projectId}, build-now {projectId}, take-default {decisionId}, answer {decisionId, text}, later {decisionId}, file-idea {text, projectId?}, approve-send {decisionId}, spend {projectId, what, amount}.",
  "The app runs reversible work at once (a merge to beta, park, re-run CI, a reversible default) and asks him itself only for money, sends, main, deletes or access. So in `say` just name what you are doing (\"Merging PR 12 on lantern.\"); never say \"Yes?\" and never claim it is done.",
  "Do not ask him back when you can find the answer: if exactly one open PR or task fits, use it, and when a field has a sensible default, pick it and say which. Ask back only when a required field is missing and the tracker, GitHub and the brain do not have it.",
  "When the prompt says an act is waiting for his answer: set `answer` to \"yes\" only if he clearly says yes to that act, \"no\" if he says no or changes his mind; otherwise leave `answer` out.",
  'Return only JSON: {"say": string, "confirm"?: {"commandId": string, "args": object, "summary": string}, "background"?: string, "answer"?: "yes" | "no"}.',
].join("\n");

export const REPLY_JSON_SCHEMA = JSON.stringify({
  type: "object",
  properties: {
    say: { type: "string" },
    confirm: { type: "object", properties: { commandId: { type: "string" }, args: { type: "object" }, summary: { type: "string" } }, required: ["commandId", "args", "summary"] },
    background: { type: "string" },
    answer: { type: "string", enum: ["yes", "no"] },
  },
  required: ["say"],
});

/** The `claude -p` argument list. Pure, so the test can read every flag. */
export function claudeArgs(prompt: string): string[] {
  return [
    "-p",
    "--output-format", "json",
    "--no-session-persistence",
    "--permission-mode", "dontAsk",
    "--tools", "Bash",
    "--allowedTools", ...ALLOWED_TOOLS,
    "--disallowedTools", ...DISALLOWED_TOOLS,
    "--append-system-prompt", SYSTEM_PROMPT,
    "--json-schema", REPLY_JSON_SCHEMA,
    "--", prompt,
  ];
}

/** The last turns as plain lines, the act waiting for his answer, then the new line. The client sends at most six turns; this clips again. */
export function buildPrompt(text: string, history: readonly AskTurn[], waitingOn?: string, githubNote?: string): string {
  const lines = history.slice(-ASK_HISTORY_TURNS).map((t) => `${t.role === "user" ? "Founder" : "You"}: ${t.text}`);
  const waiting = waitingOn ? [`Waiting for his yes or no: ${waitingOn}`, ""] : [];
  const github = githubNote ? [githubNote, ""] : [];
  return [...github, ...(lines.length ? ["Conversation so far:", ...lines, ""] : []), ...waiting, `Founder: ${text}`].join("\n");
}
