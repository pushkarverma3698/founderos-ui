# Deploy founderos-ui to the VPS

Reachable only on the tailnet at `https://<vps-tailnet-name>:8443` (Tailscale Serve, not Funnel). The public `/apply` path on 443 is not touched.

## Install (as root, on the VPS)
```bash
gh repo clone pushkarverma3698/founderos-ui /tmp/fui && sudo /tmp/fui/deploy/install.sh
sudoedit /etc/founderos-ui.env      # ALLOWED_LOGINS=alice@example.com,bob@example.com
sudo systemctl restart founderos-ui
```
Empty `ALLOWED_LOGINS` denies everyone (403). The BFF (`ADAPTER=live`, `AUTH=tailscale`) listens on 127.0.0.1:8790 as `claude-agent` with `MemoryMax=256M`, and serves the web build and `/api` on that one port.

## How it updates
`founderos-ui-deploy.timer` runs every 5 min. When `origin/main` moved, it fetches, installs and builds in `/var/lib/founderos-ui/src` as `claude-agent` (its `gh` auth reads the private repo). Root then copies `server.mjs` and `web/` to `/opt/founderos-ui` and restarts the service. No SSH key or GitHub secret.

## Check
```bash
systemctl status founderos-ui founderos-ui-deploy.timer
journalctl -u founderos-ui-deploy -n 20
cat /opt/founderos-ui/.deployed                      # deployed commit
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:8790/api/health   # 403: no login header
curl -s -H 'Tailscale-User-Login: alice@example.com' http://127.0.0.1:8790/api/health
tailscale serve status                               # 8443 tailnet only, /apply still Funnel
curl -s https://<vps-tailnet-name>:8443/api/health   # from a tailnet device
```

## Uninstall
```bash
sudo tailscale serve --https=8443 off
sudo systemctl disable --now founderos-ui-deploy.timer founderos-ui.service
sudo rm /etc/systemd/system/founderos-ui.service /etc/systemd/system/founderos-ui-deploy.service /etc/systemd/system/founderos-ui-deploy.timer
sudo systemctl daemon-reload
sudo trash /opt/founderos-ui /var/lib/founderos-ui /etc/founderos-ui.env   # or delete each path by hand
```

## Public demo (/demo)
A second process, `founderos-ui-demo.service`, runs `demo.mjs` on 127.0.0.1:8791 with `ADAPTER=mock` (it refuses to start with anything else), no auth, no env file and no data dir, `MemoryMax=128M`. It serves the `/demo/` web build (`web-demo/`) and a per-visitor mock `/api`. A visitor's state is in memory under a `fo_demo` session cookie and is dropped one hour after it was created. No sign-up form, no analytics, no request logging. The private app keeps `AUTH=tailscale` on :8443 and is not routed from the Funnel.

`install.sh` installs and starts the unit; the deploy timer rebuilds and restarts it with the private app. Publishing it is one founder step, on top of the existing Funnel (`/apply` stays as is):
```bash
sudo tailscale funnel --bg --set-path /demo http://127.0.0.1:8791
tailscale funnel status          # /apply and /demo listed, :8443 not
curl -s -o /dev/null -w '%{http_code}\n' https://<vps-node>.ts.net/demo/       # 200, from outside the tailnet
curl -s -o /dev/null -m 5 -w '%{http_code}\n' https://<vps-node>.ts.net:8443/  # fails: tailnet only
```
Unpublish: `sudo tailscale funnel --set-path /demo off`.

## Push notifications (T-13)
Web Push is off until `/etc/founderos-ui.env` has `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` and `VAPID_SUBJECT` (a `mailto:` or https URL). Make a pair once with `npx web-push generate-vapid-keys`. `/api/health` says `"push":"on"` or `"off"`. Unopened pushes go to Telegram once after 30 minutes through `claude-notify`; the sent-event log is `$DATA_DIR/push-log.json`, subscriptions are `$DATA_DIR/push-subs.json`.
