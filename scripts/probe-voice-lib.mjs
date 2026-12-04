// Pure decision logic for scripts/probe-voice.mjs. No browser, no I/O, so vitest covers it at $0.

export const DEFAULT_URL = "http://127.0.0.1:18790";
export const DEFAULT_SAY_CMD = "say -v Rishi";
export const DEFAULT_TIMEOUT_S = 45;
/** The holding line the orb says when a reply is slow (apps/web/src/voice/converse.ts ACK; a test keeps them equal). It is not an answer. */
export const ACK = "One moment, checking.";

const clean = (s) => (s ?? "").replace(/\s+/g, " ").trim();
const answers = (spoken) => (spoken ?? []).map(clean).filter((s) => s && s !== ACK);

/** Stop polling only once he was heard, the reply is on screen and something other than the holding line was spoken. */
export function isDone({ heard, reply, spoken }) {
  return Boolean(clean(heard) && clean(reply) && answers(spoken).length);
}

/** @param {string[]} argv arguments after `node scripts/probe-voice.mjs` */
export function parseArgs(argv) {
  const opts = { phrase: "", url: DEFAULT_URL, sayCmd: DEFAULT_SAY_CMD, timeoutS: DEFAULT_TIMEOUT_S, headless: false, help: false };
  const words = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i] ?? "";
    const value = () => {
      const v = argv[++i];
      if (v === undefined) throw new Error(`${a} needs a value`);
      return v;
    };
    if (a === "--url") opts.url = value();
    else if (a.startsWith("--url=")) opts.url = a.slice(6);
    else if (a === "--say-cmd") opts.sayCmd = value();
    else if (a.startsWith("--say-cmd=")) opts.sayCmd = a.slice(10);
    else if (a === "--timeout") opts.timeoutS = Number(value());
    else if (a === "--headless") opts.headless = true;
    else if (a === "--help" || a === "-h") opts.help = true;
    else if (a.startsWith("--")) throw new Error(`unknown option ${a}`);
    else words.push(a);
  }
  opts.phrase = words.join(" ").trim();
  if (!opts.help && !opts.phrase) throw new Error("give the phrase to say, e.g. \"what needs me today\"");
  if (!Number.isFinite(opts.timeoutS) || opts.timeoutS <= 0) throw new Error("--timeout must be a positive number of seconds");
  return opts;
}

/** Turn what the page showed and said into the result and the exit code. */
export function buildResult({ heard, reply, spoken, startedMs, endedMs }) {
  const spokenList = (spoken ?? []).map(clean).filter(Boolean);
  const result = {
    heard: clean(heard),
    reply: clean(reply),
    spoken: spokenList,
    seconds: Math.max(0, Math.round(((endedMs - startedMs) / 1000) * 10) / 10),
  };
  const problems = [];
  if (!result.heard) problems.push("nothing was heard");
  if (spokenList.length === 0) problems.push("nothing was spoken");
  else if (answers(spokenList).length === 0) problems.push("only the holding line was spoken, no answer");
  if (result.heard && !result.reply) problems.push("no reply on screen");
  return { result, problems, exitCode: problems.length ? 1 : 0 };
}

export function formatReport({ result, problems }) {
  const lines = [
    `heard:   ${result.heard || "(nothing)"}`,
    `reply:   ${result.reply || "(none)"}`,
    `spoken:  ${result.spoken.length ? result.spoken.map((s) => JSON.stringify(s)).join(" | ") : "(nothing)"}`,
    `seconds: ${result.seconds}`,
  ];
  lines.push(problems.length ? `FAIL: ${problems.join("; ")}` : "OK");
  return lines.join("\n");
}

export const USAGE = `usage: node scripts/probe-voice.mjs "<phrase>" [--url http://127.0.0.1:18790] [--say-cmd "say -v Rishi"] [--timeout 45] [--headless]
Plays the phrase into the real mic, taps the orb, prints heard / reply / spoken / seconds.
Exit 0 only when something was heard, a reply is on screen and an answer (not just the holding line) was spoken.`;
