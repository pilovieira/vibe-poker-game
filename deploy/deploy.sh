#!/usr/bin/env bash
# Deploy do Vibe Poker. Uso: deploy.sh [deploy|status|rollback]
# Chamado por SSH com a chave restrita (command=) ou direto no servidor.
set -euo pipefail

REPO=/home/luna/projects/vibe-poker-game
STATE=/home/luna/projects/vibe-poker-ops/state
BRANCH=main
PORT=1519
mkdir -p "$STATE"

ARG="${1:-${SSH_ORIGINAL_COMMAND:-deploy}}"
CMD="${ARG%% *}"
case "$CMD" in deploy|status|rollback) ;; *) echo "Comando invalido: use deploy, status ou rollback." >&2; exit 2 ;; esac

exec 9>"$STATE/lock"
flock -n 9 || { echo "Ja existe um deploy em andamento." >&2; exit 1; }

say() { printf '\n== %s ==\n' "$*"; }

health() {  # espera o app e o Redis responderem (ate ~30 s)
  local code=000 api=000
  for _ in $(seq 1 15); do
    code=$(curl -s -o /dev/null -w '%{http_code}' --max-time 3 "http://127.0.0.1:$PORT/healthz" || true)
    api=$(curl -s -o /dev/null -w '%{http_code}' --max-time 3 "http://127.0.0.1:$PORT/api/games" || true)
    if [ "$code" = 200 ] && [ "$api" = 200 ]; then echo "saudavel: /healthz=$code /api/games=$api"; return 0; fi
    sleep 2
  done
  echo "NAO ficou saudavel: /healthz=$code /api/games=$api" >&2
  journalctl -u vibe-poker -n 25 --no-pager 2>&1 | cut -c1-220 >&2 || true
  return 1
}

apply() {  # $1=commit antigo  $2=commit novo
  if git -C "$REPO" diff --name-only "$1" "$2" | grep -qE '^package(-lock)?\.json$'; then
    say "instalando dependencias"; (cd "$REPO" && npm ci --omit=dev --no-audit --no-fund)
  fi
  say "salvando snapshot do Redis"
  redis-cli BGSAVE >/dev/null 2>&1 || echo "aviso: BGSAVE falhou"
  say "reiniciando servico"
  sudo -n systemctl restart vibe-poker
  say "verificando"; health
}

cd "$REPO"
case "$CMD" in
  status)
    echo "commit: $(git log -1 --format='%h %s')"
    echo "servico: vibe-poker=$(systemctl is-active vibe-poker) redis=$(systemctl is-active redis-server)"
    health || true
    ;;
  deploy)
    if [ -n "$(git status --porcelain)" ]; then
      echo "O clone do servidor tem alteracoes locais; abortando." >&2; git status --short >&2; exit 1
    fi
    old=$(git rev-parse HEAD)
    git fetch -q origin "$BRANCH"
    new=$(git rev-parse "origin/$BRANCH")
    if [ "$old" = "$new" ]; then echo "Ja esta na versao $(git rev-parse --short HEAD). Nada a fazer."; exit 0; fi
    echo "$old" > "$STATE/prev"
    say "atualizando $(git rev-parse --short "$old") -> $(git rev-parse --short "$new")"
    git log --format='  %h %s' "$old..$new"
    git merge --ff-only -q "origin/$BRANCH"
    apply "$old" "$new"
    echo; echo "Deploy concluido: $(git log -1 --format='%h %s')"
    ;;
  rollback)
    [ -s "$STATE/prev" ] || { echo "Nao ha versao anterior registrada." >&2; exit 1; }
    cur=$(git rev-parse HEAD); prev=$(cat "$STATE/prev")
    say "voltando $(git rev-parse --short "$cur") -> $(git rev-parse --short "$prev")"
    git reset -q --hard "$prev"
    apply "$cur" "$prev"
    echo "$cur" > "$STATE/prev"
    echo; echo "Rollback concluido: $(git log -1 --format='%h %s')"
    ;;
esac
