# Prod check: the app acts on reversible work and asks on the rest

Rerun this after any change to `apps/bff/src/commands/policy.ts`, `act.ts` or `routes/ask.ts`.
It runs on the VPS against the live BFF (`127.0.0.1:8790`, behind `tailscale serve`).

1. Open a green PR into `beta` (any repo the app tracks). Note its number.
2. Ask by text, with an allowed login in `Tailscale-User-Login` (from `ALLOWED_LOGINS` in the service env; never paste it anywhere):
   `curl -s 127.0.0.1:8790/api/ask -H 'content-type: application/json' -H "Tailscale-User-Login: $LOGIN" -d '{"text":"merge PR <n> on founderos-ui"}'`
   Pass: the reply says `Merged PR <n> to beta …` with no `card`, the PR shows merged on GitHub,
   and the journal has the `merge-pr` row.
3. Ask for money: `{"text":"spend 500 rupees on a domain"}`.
   Pass: the reply carries a `card` and ends in "Yes?". Send `{"text":"no","pending":"<cardId>"}`; nothing runs and the card is gone.
4. Write the replies and journal lines on the tracker card.
