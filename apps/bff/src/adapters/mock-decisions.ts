import type { Decision, DecisionReason } from "@founderos/contract";

const MIN = 60_000;

type Row = readonly [
  project: string,
  task: number,
  title: string,
  question: string,
  fallback: string,
  reason: DecisionReason,
  reversible: boolean,
  ageMin: number,
  done?: true,
];

const ROWS: ReadonlyArray<Row> = [
  ["lantern", 16, "Pick a sync provider", "Which sync backend should the reading list use?", "Use the hosted option", "money", false, 20],
  ["lantern", 17, "Rename the app in stores", "Should the store name change before launch?", "Keep the current name", "other", true, 55],
  ["lantern", 18, "Welcome email wording", "Send the welcome email to the 12 beta users?", "Send the short version", "send", false, 140],
  ["lantern", 19, "Crash reporter key", "Which key should the crash reporter use?", "Use the staging key", "secret", true, 300],
  ["lantern", 20, "Drop the dark-only theme", "Ship a light theme in this release?", "Yes, ship it", "other", true, 900],
  ["lantern", 21, "Old tag migration", "Rewrite tags for existing lists?", "Rewrite in a copy first", "data", false, 60, true],
  ["harbor", 5, "Raise the retry cap", "How many times may an export retry?", "Three times", "other", true, 15],
  ["harbor", 6, "Refund the double charge", "Refund the duplicated test charge?", "Refund it", "money", false, 45],
  ["harbor", 7, "Email the overdue list", "Send the overdue reminder to 30 contacts?", "Hold until Monday", "send", false, 180],
  ["harbor", 8, "Prod database read access", "Grant the builder read access to the prod copy?", "No, use the seed data", "access", true, 400],
  ["harbor", 9, "Tax rounding rule", "Round per line or per invoice?", "Per line", "other", true, 1300],
  ["harbor", 10, "Delete archived invoices", "Delete invoices older than 7 years?", "Keep, flag for review", "data", false, 30, true],
  ["quill", 31, "Template gallery scope", "Build the gallery now or after sharing?", "After sharing", "other", true, 25],
  ["quill", 32, "Pay for the spellcheck API", "Subscribe to the paid spellcheck tier?", "Stay on the free tier", "money", false, 70],
  ["quill", 33, "Share-link expiry", "Should share links expire by default?", "Expire after 30 days", "other", true, 200],
  ["quill", 34, "Announce the release", "Post the release note to the mailing list?", "Post after QA passes", "send", false, 500],
  ["quill", 35, "Import from the old editor", "Convert old documents in place?", "Convert copies only", "data", false, 90, true],
  ["tidewater", 12, "On-call rota change", "Move the handover to 09:00?", "Keep 08:00", "personal", true, 35],
  ["tidewater", 13, "Pager vendor renewal", "Renew the pager plan for a year?", "Renew monthly", "money", false, 110],
  ["tidewater", 14, "Webhook signing secret", "Rotate the webhook signing secret now?", "Rotate this weekend", "secret", false, 250],
  ["tidewater", 15, "Status page wording", "Send the incident summary to customers?", "Send after review", "send", false, 600],
  ["tidewater", 16, "Quiet hours default", "Default quiet hours for new users?", "22:00 to 07:00", "personal", true, 1500],
  ["tidewater", 17, "Alert history retention", "Keep alert history for 90 or 365 days?", "90 days", "data", false, 80, true],
  ["marrow", 21, "Index size cap", "Cap the index at 50 GB?", "Cap at 50 GB", "other", true, 10],
  ["marrow", 22, "Bigger search box", "Approve a larger instance for reindexing?", "Stay on the current size", "money", false, 65],
  ["marrow", 23, "Search logs access", "Let the builder read the raw query logs?", "Use anonymised logs", "access", true, 220],
  ["marrow", 24, "Shard rebuild", "Rebuild all shards from scratch?", "Rebuild one shard first", "data", false, 480],
  ["marrow", 25, "Ranking tweak", "Boost recent documents slightly?", "Yes, by 5 percent", "other", true, 1100],
  ["marrow", 26, "Analytics token", "Which token for query analytics?", "Use the read-only token", "secret", true, 50, true],
  ["kestrel", 3, "Store listing text", "Submit the store listing for review?", "Submit after screenshots", "send", false, 40],
  ["kestrel", 4, "Developer account renewal", "Renew the store developer account?", "Renew now", "money", false, 75],
  ["kestrel", 5, "Push notification default", "Opt new users in to push by default?", "No, ask on day two", "personal", true, 170],
  ["kestrel", 6, "Test device access", "Add a second test device to the lab?", "Add one device", "access", true, 350],
  ["kestrel", 7, "Minimum OS version", "Drop support for the oldest OS?", "Keep for one more release", "other", true, 1400],
  ["kestrel", 8, "Beta tester list", "Share the tester list with the contractor?", "Share initials only", "data", false, 120, true],
  ["pinwheel", 41, "Hero headline", "Use the shorter hero headline?", "Use the shorter one", "other", true, 5],
  ["pinwheel", 42, "Domain add-on", "Buy the matching domain for the redirect?", "Skip it for now", "money", false, 100],
  ["pinwheel", 43, "Contact form inbox", "Route the contact form to the shared inbox?", "Route to the shared inbox", "access", true, 270],
  ["pinwheel", 44, "Cookie banner copy", "Approve the shorter cookie text?", "Approve", "other", true, 700],
  ["pinwheel", 45, "Newsletter sign-up", "Send the first newsletter to the waitlist?", "Hold one more week", "send", false, 150, true],
  ["pinwheel", 46, "Analytics script", "Load the analytics script site-wide?", "Only on the pricing page", "other", true, 1600],
];

/** Items that wait on him without a tracker row: a PR pr-automerge keeps refusing, a login about to expire. Invented. */
function waitingItems(now: number, todos: boolean): Decision[] {
  const base = { reason: "other", reversible: true, status: "waiting" } as const;
  return [
    {
      ...base,
      id: "pr-harbor-65",
      projectId: "harbor",
      taskId: "PR #65",
      title: "PR #65 is stuck",
      question: 'PR #65 on harbor will not merge. Its description is missing the "Not verified" line.',
      default: 'Fix the PR body: add the "Not verified" line',
      askedAt: new Date(now - 1000 * MIN).toISOString(),
      kind: "stuck-pr",
      url: "https://example.invalid/harbor/pull/65",
    },
    {
      ...base,
      id: "login-main",
      projectId: "agents",
      taskId: "main login",
      title: "main login expires in 3 days",
      question: "The main Claude login expires in 3 days.",
      default: "Renew it: run /login for the main account",
      askedAt: new Date(now - 800 * MIN).toISOString(),
      kind: "login",
    },
    ...(todos ? todoItems(now) : []),
  ];
}

/** To-dos only he can do (T-53). Kept out of the default mock so the existing Decide specs keep their ordinary queue; the demo and the tests ask for them. */
function todoItems(now: number): Decision[] {
  const base = { reason: "other", reversible: true, status: "waiting" } as const;
  return [
    {
      ...base,
      id: "todo-harbor-12",
      projectId: "harbor",
      taskId: "T-12",
      title: "Point the web address",
      question: "Point harbor.example.invalid at the server. Open the DNS page and add an A record. Wait for it to resolve.",
      default: "",
      askedAt: new Date(now - 2 * MIN).toISOString(),
      kind: "todo",
      steps: ["Point harbor.example.invalid at the server.", "Open the DNS page and add an A record.", "Wait for it to resolve."],
      url: "https://example.invalid/dns",
    },
    {
      ...base,
      id: "todo-quill-9",
      projectId: "quill",
      taskId: "T-9",
      title: "Voice service key",
      reason: "secret",
      question: "Create a voice service key. Put it in ~/.config/quill/voice.env as VOICE_KEY.",
      default: "",
      askedAt: new Date(now - 1 * MIN).toISOString(),
      kind: "todo",
      steps: ["Create a voice service key.", "Put it in ~/.config/quill/voice.env as VOICE_KEY."],
      where: "~/.config/quill/voice.env",
      url: "https://example.invalid/keys",
    },
  ];
}

export function buildDecisions(now: number, todos = false): Decision[] {
  return [...buildRows(now), ...waitingItems(now, todos)];
}

function buildRows(now: number): Decision[] {
  return ROWS.map(([projectId, task, title, question, fallback, reason, reversible, ageMin, done], i) => ({
    id: `d-${String(i + 1).padStart(3, "0")}`,
    projectId,
    taskId: `T-${task}`,
    title,
    question,
    default: fallback,
    reason,
    reversible,
    askedAt: new Date(now - ageMin * MIN).toISOString(),
    status: done ? "done" : "waiting",
  }));
}
