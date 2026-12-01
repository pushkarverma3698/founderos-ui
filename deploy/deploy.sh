#!/usr/bin/env bash
# Runs as root from founderos-ui-deploy.service. Fetch, install and build run as claude-agent
# (its gh auth reads the private repo); root only copies and restarts.
set -euo pipefail
REPO="pushkarverma3698/founderos-ui"
SRC=/var/lib/founderos-ui/src
DEST=/opt/founderos-ui
AS=(runuser -u claude-agent --)

if [ ! -d "$SRC/.git" ]; then
  mkdir -p "$(dirname "$SRC")"
  chown claude-agent: "$(dirname "$SRC")"
  "${AS[@]}" gh repo clone "$REPO" "$SRC"
fi
"${AS[@]}" git -C "$SRC" fetch --quiet origin main
new=$("${AS[@]}" git -C "$SRC" rev-parse origin/main)
old=$(cat "$DEST/.deployed" 2>/dev/null || true)
[ "$new" = "$old" ] && exit 0

"${AS[@]}" git -C "$SRC" checkout --quiet --force --detach "$new"
"${AS[@]}" bash -c "cd '$SRC' && pnpm install --frozen-lockfile && pnpm build"

# Stage next to the live copy, then swap.
[ -e "$DEST/web.new" ] && rm -r "$DEST/web.new"
cp -r "$SRC/apps/web/dist" "$DEST/web.new"
cp "$SRC/apps/bff/dist/server.mjs" "$DEST/server.mjs.new"
[ -e "$DEST/web" ] && rm -r "$DEST/web"
mv "$DEST/web.new" "$DEST/web"
mv "$DEST/server.mjs.new" "$DEST/server.mjs"
echo "$new" > "$DEST/.deployed"
systemctl restart founderos-ui.service
echo "deployed $new"
