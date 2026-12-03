# Surfaces and automations

**Date:** 2026-12-02. **Status:** active. Extends `docs/plan.md` (what to build) and `docs/design.md` (how it looks). Tasks: `tracker list --project founderos-ui`.

This doc answers two questions: what slows the founder down, and which surface (phone, desktop, car, Siri, Telegram) removes each slowdown. Every number below was measured on 2026-12-02 from the Claude Code transcripts on the laptop and the VPS.

## What slows him down
The data covers 341 sessions from 2026-05-20 to 2026-12-01 (146 on the laptop, 195 on the VPS) and 957 messages he typed.

| Slowdown | Count | What it costs him |
|---|---|---|
| Context compactions | 512 (466 on the laptop, in 85 sessions; one session had 78) | Each one loses detail, and he re-explains. |
| Tool errors | 1,529 | Retries and wasted turns. |
| API errors | 442, with 22 usage-limit hits | Sessions stop mid-task, and he restarts them. |
| Permission refusals | 196 by hooks, 167 by the auto-mode classifier, 18 by him | Work stalls until someone reads the refusal. |
| `/model` switches | 77 | Each switch rebuilds the prompt cache. |
| `/compact` and `/goal` typed by hand | 88 and 70 | He does by hand what settings should do. |
| Turns ending `Verdict: NO` only because CI was still running | about 99 | False alarms in his phone stream. |
| Work marked NOT VERIFIED because it had never run live | about 35 | He asks again later. |

What his messages ask for, hand-coded from 889 of them:

| Theme | Messages |
|---|---|
| "What's the status?" | about 110 |
| "Is it really done? Did you test it?" | about 70 |
| Small approvals ("go ahead", "merge it") | about 70 |
| He relays text between tools or does a step by hand | about 60 |
| Job applications stalled | about 60 |
| The same dispatch command typed again | about 50 |
| Branch and PR clutter | about 45 |
| Sessions or usage windows dying | about 30 |
| Rules he set that did not stick | about 30 |
| Hand-offs between sessions | about 30 |
| Credentials pasted in chat | about 12 |

What agents hand back to him, from the "Outstanding from your end" blocks: decisions (about 97), merges (61), live tests (54), uploads (36), cleanup (35), secrets (31), sudo and infra (27), logins (26), billing (17).

Three things follow:
1. **Most of his time goes on asking for status and approving small steps.** Status questions, small approvals and relays add up to about 240 messages. A surface that shows status unasked and takes a one-word answer removes most of them.
2. **Agents hand back things that are not his to do.** Live tests, merges on green CI, cleanup and pending CI are agent work. Only decisions, money, secrets, logins and billing are truly his.
3. **The same nine blockers keep coming back:** CI billing on two orgs, the scraper token, staging uptime, the web address for the new app, re-logins on Google and the alt accounts, the Workday route, and the stuck auto-merges. Each one should be a decision card that he answers once.

## One command layer for every surface
Each thing he can do is a **command** in one registry. Voice, text, buttons, the desktop palette, Siri Shortcuts, Telegram and car replies all call the same registry, so a feature is built once and works everywhere.

- **Where it lives.** Schemas in `packages/contract` (`Command`, `CommandResult`). Handlers in `apps/bff`, at `POST /api/commands`.
- **Routing.** An exact phrase table goes first (the T-11 intent parser, pure and unit-tested). Then a small classifier maps free text to a command id at temperature 0. Anything open-ended ("why is Oplify CI red?") starts a Claude Code routine run and comes back as a Brief item. The classifier never runs a command above tier 1 on its own.
- **Transcribed speech is untrusted.** A job ad or an email read aloud can contain "approve everything". Commands take ids and options, never free text that gets executed.

| Tier | Examples | By voice | By tap | Guard |
|---|---|---|---|---|
| 0 · read | brief, status, "what's waiting", repeat, why | yes | yes | none |
| 1 · reversible | take the default, later, park, answer, file an idea, build now, re-run CI | yes | yes | 10 s undo |
| 2 · sent as him | email, application, message | no | yes | read-back card, then the FounderOS HITL row |
| 3 · money, delete, release, secret, access | pay, delete, promote a client to production, rotate a key | no | phone only, never in the car | reason in plain words; the card pins the PR head SHA, the amount cap and an expiry |

Since T-56 one pure function (`apps/bff/src/commands/policy.ts`) applies the founder's rule on top of the tiers: the assistant runs reversible work itself and says what it did in one line, and asks only for money, a send as him, main (prod), an irreversible data change, access, or a fact about him. A merge to `beta` on green CI is reversible and runs without a card; a merge or promotion to `main` keeps the tier 3 card. Decide lists only those real decisions; reversible defaults are one batch line he can hold for 10 s.

An approval card is void if the PR head moves or the expiry passes. This matches FounderOS rule #35: a verdict is stale once the head moves.

**Handbacks become cards.** A routine that needs him emits one typed handback: kind, project, the ask, a default, a deadline, evidence and a dedupe key. It shows up as one Decide card, one push and at most one Telegram message. It closes itself when its PR merges or its row is Done (founderos-app T-4 and T-5 build the server side). "CI still running" shows as a state on the card and creates no handback.

## Surfaces
His daily phone is Android, so Android and Android Auto come first. iPhone and CarPlay follow when the Apple account decision is made.

### Phone (the PWA)
- **For:** Brief, Decide, Watch and Ask, with the orb as the one talk control (`docs/design.md`).
- **Adds:** a "Waiting on you" count on the home screen, ranked by age and cost. It includes stuck pull requests (the hourly auto-merge refuses two today: FounderOS #1417 and claude-agent-setup #65) and logins about to expire.
- **Cannot:** appear in either car, or listen in the background on iOS.

### Desktop
- **For:** Watch in full 3D, reading long Briefs, and many answers in a row.
- **Adds:** `⌘K` opens a command palette over the same registry. Keys in Decide: `y` takes the default, `l` is later, `u` is undo, `/` is Ask.
- Same PWA, wider layout. No separate app.

### Telegram
- Stays as the fallback channel and the one thread that already exists.
- **It may already work in the car for free.** Android Auto reads messaging-app notifications aloud and takes a spoken reply. One device test settles it (T-23). If it works, Telegram is a second car channel at $0 next to the Android shell.

### Android Auto (`apps/android`, ui T-15)
- A Capacitor shell posts each decision as a MessagingStyle notification. Android Auto reads it aloud, and his spoken reply goes back through RemoteInput to `POST /api/commands`. A sideloaded debug build works for this, with no Play account.
- Tier 0 and 1 commands only. Tier 2 and 3 say "that one needs your phone" and stay on the card.
- Tap buttons on the car screen need the Car App Library and Play's internal test track ($25 once). That comes later.

### CarPlay and iPhone (ui T-16, parked)
Every CarPlay path needs a native iOS app and the Apple Developer Program ($99 a year).
- **Cheapest path, iOS 27:** any app's widgets and Live Activities can show in CarPlay with no entitlement (WWDC26 session 212). A "3 decisions waiting" widget and a Live Activity for a running build need nothing from Apple beyond the account.
- **Voice path:** iOS 26.4 added a voice-based conversation category for CarPlay apps. It is voice-only, has at most two action buttons, and the user opens it by tapping the icon. NOT VERIFIED: the entitlement's approval criteria and timeline.
- **Siri:** App Intents ("Hey Siri, what's waiting?") ship in the same native app.
- **Today, with no native app:** a Siri Shortcut can POST to `/api/commands` from an iPhone on the tailnet.

### Watch
Out of v1. Watch faces come for free later from the native apps' widgets.

## Car features: what makers charge for, and what we give free
Makers sell these inside connected-services packages. Public prices found on 2026-12-02: Mercedes me about $150 a year, BMW Digital Premium $9.99 a month, Toyota $15–25 a month, Tesla Premium Connectivity $9.99 a month or $99 a year, OnStar $19.99–34.99 a month, Tata iRA ₹1,999 a year, Mahindra ₹2,499 a year. Driver assist is sold apart: Ford BlueCruise $495 a year, GM Super Cruise $39.99 a month.

| Feature | In a paid package? | Can a phone do it? | Ours |
|---|---|---|---|
| A voice assistant that knows your work | voice assistants yes; none knows his projects | Yes | **Build.** Drive mode and Android Auto read the Brief and answer decisions. |
| Calendar and email read-out | yes | Yes; Gemini in Android Auto already reads Gmail and Calendar | **Skip.** Use Gemini. We read decisions and the Brief only. |
| Find my car | yes | Yes: save the location when the phone leaves the car's Bluetooth | **Build** in the Android shell. |
| Trip log | yes | Yes: time and place at Bluetooth connect and disconnect | **Build**, from the same event. |
| A Brief when the drive starts | no | Yes | **Build.** The phone joining the car starts the Brief aloud. |
| Maintenance reminders | yes | Partly; needs odometer input | Later, from the trip log. |
| Fuel prices, speed cameras | some | Yes; free in Waze and Google Maps | **Skip.** It already exists. |
| Crash detection, hotspot, streaming | yes | Yes; phones already do it | **Skip.** |
| Remote start, lock, climate, driver assist | yes | No: needs the maker's telematics, with no public API | **Cannot.** |

**What no car gives, and we can:** answer decisions while driving; "build now" by voice and arrive to a PR; a Brief sized to the drive; a one-line spoken summary of what he approved when the drive ends.

## Claude Code is the brain: practices
Claude Code does the work, so its habits are product features. Each practice below names its mechanism. A rule without a mechanism decays (FounderOS rule #27).

| Practice | Why (measured) | Mechanism |
|---|---|---|
| A fallback model that differs from the main model | `fallbackModel` equals `model` (sonnet) on the laptop, so an overload has no failover | agent-setup T-11 |
| Pick the model per routine at start, not mid-session | 77 `/model` switches; each rebuilds the cache | routine confs pin `--model`; agent-setup T-11 note |
| `/clear` between tasks; one task per session | 512 compactions, 466 of them on the laptop | routines already run one task per run; interactive sessions hand off with a fork |
| Narrow allow rules for what hooks and the classifier refuse | 196 hook and 167 classifier refusals | agent-setup T-7, T-8, T-9, T-18 |
| A background wait for green CI, then merge on the reviewed head | about 99 false `Verdict: NO` lines | agent-setup T-10, then T-32: pending CI is a state at turn end |
| Skill descriptions under the 1,536-character cap; rarely used skills not auto-invoked | long descriptions load into every session | agent-setup T-11 note |
| A routine's goal names a check it prints | goals without a printed check end on a summary | routine confs |
| Voice never runs Claude Code with `bypassPermissions` | voice text is untrusted | the command registry: open asks start a routine with its fixed allowlist |
| Steering a live session uses Anthropic's Remote Control | rebuilding it would be a second, weaker copy | the app links to the session and leaves the driving to Remote Control |

Logins and keys: 26 login and 31 secret handbacks. A daily check of every token's expiry files one decision a week ahead (agent-setup T-33), so he never learns about a dead token from a failed run.

## Order
State on 2026-12-02, from `tracker list --project founderos-ui`:
1. **Built and merged to beta:** the command registry with the tier 2–3 confirm tap (T-21, T-31), "Waiting on you" with stuck PRs and expiring logins (T-22, T-32), voice core, Drive and push (T-11 to T-13), offline (T-14), the Android Auto shell (T-15), the ⌘K palette (T-24), the drive log (T-25) and the Brief that starts with the drive (T-26).
2. **Not running yet:** founderos-ui is not installed on the VPS (T-28). It needs beta promoted to main and one root run of `deploy/install.sh`.
3. **Needs his phone:** the Telegram-in-the-car device test (T-23).
4. **After the $99 decision:** the iOS app with widgets and Live Activities in CarPlay, App Intents, then the CarPlay voice app (T-16, parked).

Siri Shortcuts on the tailnet work once T-28 is done: they POST to the same `/api/commands`.

## Who builds what
Decided 2026-12-01 (T-27, PR #11): founderos-ui builds the clients and founderos-app builds the server (the queue, voice policy, OAuth). Four features had a row in both trackers: Drive (ui T-12, app T-10), the phone app (ui T-13/T-14, app T-7), Android Auto (ui T-15, app T-19) and CarPlay (ui T-16, app T-18). The app rows hold only the server work.

## Decisions only he can make
Each one has a default. A tracker card holds it until he answers.

| Decision | Default |
|---|---|
| Apple Developer Program, $99 a year (CarPlay, Siri, TestFlight) | wait until Android Auto is in daily use |
| Play Console, $25 once (car tap buttons, store listing) | wait; the sideloaded build covers voice replies |
| Can voice approve a send after a read-back? His 2026-11-30 note says yes for reversible sends; `docs/design.md` says buttons only | buttons only until he confirms |
| A read-only Postgres role for routines and the approvals view (agent-setup T-34, ui T-19) | SELECT only, on the founderos and brain databases |
| Web address for the new app (app T-7, T-12) | a subdomain he already owns |
| Voice service and monthly cap (app T-9) | browser engines only, $0 |
| GitHub Actions billing on the two orgs | raise the limit once |
