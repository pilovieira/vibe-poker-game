#!/usr/bin/env bash
# Uso: sudo /home/luna/projects/vibe-poker-ops/install.sh
# Instala e inicia o servico (precisa do clone com node_modules e do .env prontos).
set -euo pipefail
cd "$(dirname "$0")"
install -m 644 vibe-poker.service /etc/systemd/system/vibe-poker.service
systemctl daemon-reload
systemctl enable --now vibe-poker
sleep 2
systemctl --no-pager status vibe-poker | head -8
curl -fsS http://127.0.0.1:1519/healthz && echo
