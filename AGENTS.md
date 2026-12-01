# founderos-ui — agent instructions

Generic rules (roles, evidence, git, writing style) live in `~/.agents/AGENTS.md`. This file is what is true of this repo. The product spec is `docs/plan.md`: read it before the first edit.

## What it is
This repo holds the founder's one app for every project routine. It has four modes: Brief, Decide, Watch and Ask. It runs on the phone first, then in the car. It owns every client (Drive, phone app, Android Auto, CarPlay); `founderos-app` owns the server (queue, voice policy, OAuth). Backlog: `tracker next --project founderos-ui` (`pushkarverma3698/founderos-tracker/ui.csv`), task contract: the `founderos-ui-task` skill.

## Layout
```
apps/web/          Vite + React + TS PWA (three, @react-three/fiber, drei)
apps/bff/          Node 22 + TS + Hono: tokens, adapters, HTTP + SSE
packages/contract/ zod schemas + types; the only thing web imports from outside itself
```
These are created by T-1. Until then the repo holds only docs.

## Commands that prove it works
```bash
pnpm install --frozen-lockfile
pnpm lint      # tsc --noEmit + eslint
pnpm test      # vitest, mock adapter, no network, $0
pnpm build
pnpm e2e       # Playwright, headless; phone 390x844 + desktop 1280x800 screenshots
```
Use `cmd > /tmp/x-$$.log 2>&1; echo "exit=$?"`, because piping into `tail` hides the exit code.

## Rules
1. `apps/web` imports nothing from `apps/bff`. It imports only `packages/contract` (enforced by lint once T-1 adds the rule).
2. Every test runs on the `mock` adapter: no real tracker, GitHub or Telegram calls, no keys and no paid calls.
3. Tokens live only in the BFF's environment. Nothing secret reaches the web bundle (no `VITE_*` secrets).
4. The UI never sends anything as the founder. Emails, applications and messages stay behind FounderOS HITL approval. The UI shows those rows and links to them.
5. A tracker write (answer, take the default, new card) goes through the `tracker` CLI, never by editing the CSV.
6. Every 3D view has a 2D fallback that shows the same information, used for `prefers-reduced-motion`, no WebGL or Drive mode.
7. No source file over 400 lines. There are no fail-open catches without a `// allow-failopen: <reason>` comment.
8. No personal data (phones, emails, UPI ids, keys) in code, fixtures, docs or PR bodies. Mock data is invented.

## Branches and deploy
- Work goes on `feat/t<n>-<slug>`, cut by `tracker claim` from `origin/beta`. Each PR targets `beta`. Never push to `main`.
- Promotion: `chore/promote-<date>` built as `origin/main` plus a merge of `origin/beta`, merged with a merge commit (never squash).
- The deploy target (from T-7) is `/opt/founderos-ui` on the VPS, written only by the deploy job. It is never edited by hand.
