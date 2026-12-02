# FounderOS UI plan

**Date:** 2026-12-01. **Status:** active. Tasks: `tracker list --project founderos-ui` (`founderos-tracker/ui.csv`). Visual design: `docs/design.md` (direction 4 · Voice, picked 2026-12-02). Surfaces, the command layer and car features: `docs/surfaces.md`.

## Why
Every project routine already builds on its own. What still costs the founder time is reading and answering it, and today that all happens in one Telegram chat.
- On 2026-12-01 `tracker needs` listed 44 open founder decisions across 7 projects. Each one is answered by typing `T-<n>: take the default` in a terminal or a chat.
- The routines sent 45 Telegram reports in the last 7 days, all into one chat and in no order.
- He spends a lot of time in the car, and that is also his main market.

This app is the one place he switches to. Headline metric: **decisions waiting** and **median time to answer** one. Both should fall week over week.

## Four modes
| Mode | What he sees | What he can do |
|---|---|---|
| Brief | What moved since he last looked: merged work in plain words per project, red CI, routine reports. It takes 30 seconds to read and can be read aloud. | Mark it seen. Open a project. |
| Decide | One question at a time, with its default, why it matters and the project. | Take the default, answer, or park it. Each choice can be undone for 10 s, so there are no confirm dialogs. |
| Watch | The live system in 3D. Projects are nodes, a running builder is a light, a merge is a pulse and a waiting decision glows. A 2D list is the fallback. | Tap a node to see its runs, PRs and decisions. |
| Ask | A text or voice box. | Turn an idea into a task card in the right project, with a preview before it is filed. "Build now" starts that project's routine, then he watches it run. |

Anything sent as him (emails, applications, messages) stays behind FounderOS's HITL approval. The UI shows those rows, and v1 links to the existing `/apply` Mini App. It never sends anything itself.

## Architecture
```
apps/web          Vite + React + TS PWA; the Voice look with a CSS 3D orb, no WebGL. Imports only packages/contract.
apps/bff          Node 22 + TS + Hono. Holds every token; serves the contract over HTTP + SSE.
packages/contract zod schemas + types: Brief, Decision, Project, Run, Event, Idea. The one seam.
apps/android      later: Capacitor shell for Android Auto.
```
- **Adapters behind the contract.**
  - `mock` is the demo mode and the $0 dev loop. Every test runs on it.
  - `live` reads what already exists: the `tracker` CLI (`needs`, `list`, `unblock`, `add`), GitHub (PRs and CI), the routine notify log (`/var/log/telegram/notify-*.jsonl`), systemd routine status, and FounderOS HITL rows (read-only).
  - The later SaaS backend implements the same contract, so the UI moves over unchanged.
- **No new queue and no new database in v1.** Answers go back through `tracker unblock` and take-default. The tracker stays the single source of truth.
- **No login or domain in v1.**
  - The BFF runs on the VPS in its own tree.
  - `tailscale serve` on `:8443` exposes it only to the tailnet, over https.
  - Identity comes from the `Tailscale-User-Login` header, checked against an allowlist.
  - The public Funnel (`/apply` today) gets only a mock-data `/demo`.
- **Push.**
  - Web Push (VAPID) comes first. Telegram is the fallback when a push goes unread.
  - Each message has one owner, so he is never pinged twice.

## The car
1. **Drive mode** in the PWA:
   - Large type and no 3D.
   - Brief is read aloud with `speechSynthesis`.
   - Decide is answered by voice ("take the default", "park it") with the Web Speech API.
   - Phone audio plays over the car's Bluetooth. It works in any car and costs $0.
2. **Android Auto:**
   - A Capacitor Android shell posts each decision as a MessagingStyle notification with a voice reply.
   - Android Auto reads it aloud and sends his spoken answer back.
   - Apps are not allowed to draw their own UI on the car screen, so templates and messaging are the only route.
3. **CarPlay:** needs an Apple Developer account and the CarPlay messaging entitlement. That is the founder's money decision, and it is blocked until he decides.

## Out of v1
Accounts, a domain, multi-tenant use, and answering FounderOS HITL rows in the app. The last one is a later card. Until then the app links to `/apply`.

## Order
T-1 adds the scaffold and the CI boot check. Then: contract and mock → look → Decide → Brief → live adapters → deploy to the tailnet → Watch → Ask → voice → Drive mode → push → Android Auto. The tracker's `Depends on` column holds the exact order.
