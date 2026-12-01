#!/usr/bin/env bash
# Server-side deploy for Vibe Poker, same flow as the other apps on luna.
# Install it OUTSIDE the git clone (e.g. /home/luna/projects/vibe-poker-ops/deploy.sh) and point the
# forced command of the deploy key at it, so a `git pull` can never change what the key is allowed to run.
#   ssh vibe-poker-deploy            -> deploy
#   ssh vibe-poker-deploy status
#   ssh vibe-poker-deploy rollback   -> goes back to the previous commit (Redis data is not touched)
set -euo pipefail

APP_DIR=/home/luna/projects/vibe-poker-game
SERVICE=vibe-poker
STATE_FILE=/home/luna/projects/vibe-poker-ops/vibe-poker.previous
BRANCH=main

cd "$APP_DIR"
port() { grep -E '^PORT=' .env 2>/dev/null | cut -d= -f2 || true; }
PORT=$(port); PORT=${PORT:-1519}

health() {
  for _ in $(seq 1 20); do
    if curl -fsS "http://127.0.0.1:$PORT/healthz" >/dev/null 2>&1 \
      && [ "$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:$PORT/")" = 200 ] \
      && [ "$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:$PORT/api/games")" = 200 ]; then
      echo "health: ok"
      return 0
    fi
    sleep 1
  done
  echo "health: FAILED (see: journalctl -u $SERVICE -n 50)"
  return 1
}

restart() {
  # best-effort snapshot of the Redis data before the new code starts
  if command -v redis-cli >/dev/null 2>&1 && [ -f .env ]; then
    url=$(grep -E '^REDIS_URL=' .env | cut -d= -f2- || true)
    redis-cli ${url:+-u "$url"} --no-auth-warning BGSAVE >/dev/null 2>&1 || echo "warning: Redis BGSAVE failed"
  fi
  sudo -n systemctl restart "$SERVICE"
  health
}

deploy() {
  if [ -n "$(git status --porcelain)" ]; then
    echo "The clone on the server has local changes; refusing to deploy. Never edit code on the server."
    exit 1
  fi
  old=$(git rev-parse HEAD)
  git fetch --quiet origin
  git checkout --quiet "$BRANCH"
  git merge --ff-only --quiet "origin/$BRANCH"
  new=$(git rev-parse HEAD)
  echo "commit: $(git rev-parse --short "$old") -> $(git rev-parse --short "$new")"
  if [ ! -d node_modules ] || ! git diff --quiet "$old" "$new" -- package-lock.json; then
    npm ci --omit=dev --no-audit --no-fund
  fi
  echo "$old" > "$STATE_FILE"
  restart
}

rollback() {
  [ -f "$STATE_FILE" ] || { echo "no previous commit recorded"; exit 1; }
  prev=$(cat "$STATE_FILE")
  git checkout --quiet --detach "$prev"
  npm ci --omit=dev --no-audit --no-fund
  echo "rolled back to $(git rev-parse --short HEAD) (the next deploy returns to $BRANCH)"
  restart
}

status() {
  echo "commit:  $(git rev-parse --short HEAD) ($(git log -1 --format=%s))"
  echo "service: $(systemctl is-active "$SERVICE" || true)"
  health || true
}

case "${SSH_ORIGINAL_COMMAND:-${1:-deploy}}" in
  deploy)   deploy ;;
  status)   status ;;
  rollback) rollback ;;
  *) echo "usage: deploy | status | rollback"; exit 2 ;;
esac
