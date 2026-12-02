#!/usr/bin/env bash
# Idempotent. Run as root on the VPS from a checkout: sudo deploy/install.sh
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "run as root" >&2; exit 1; }
HERE="$(cd "$(dirname "$0")" && pwd)"
DEST=/opt/founderos-ui

install -d -o root -g root "$DEST" "$DEST/deploy"
install -m 0755 "$HERE/deploy.sh" "$DEST/deploy/deploy.sh"
install -d -o claude-agent -g claude-agent /var/lib/founderos-ui
# Allowed logins live outside git. Created empty (denies everyone) only if absent.
if [ ! -f /etc/founderos-ui.env ]; then
  printf 'ALLOWED_LOGINS=\n' > /etc/founderos-ui.env
  chmod 0644 /etc/founderos-ui.env
  echo "edit /etc/founderos-ui.env: set ALLOWED_LOGINS=<comma list of tailscale logins>"
fi
for u in founderos-ui.service founderos-ui-demo.service founderos-ui-deploy.service founderos-ui-deploy.timer; do
  install -m 0644 "$HERE/$u" "/etc/systemd/system/$u"
done
systemctl daemon-reload
systemctl enable founderos-ui.service founderos-ui-demo.service
systemctl enable --now founderos-ui-deploy.timer
# First build now (it restarts the service itself when it deploys), then make sure the service is up.
systemctl start founderos-ui-deploy.service
systemctl start founderos-ui.service
systemctl start founderos-ui-demo.service
# Tailnet only. The Funnel config (/apply on 443) is left alone. The public /demo Funnel path is a separate
# step (deploy/README.md "Public demo"), run by the founder.
tailscale serve --bg --https=8443 http://127.0.0.1:8790
tailscale serve status
