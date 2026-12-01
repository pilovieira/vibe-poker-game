#!/usr/bin/env bash
# Uso: sudo /home/luna/projects/vibe-poker-ops/sudoers.sh
# Permite ao usuario luna reiniciar o vibe-poker sem senha (usado pelo deploy).
set -euo pipefail
f=/etc/sudoers.d/vibe-poker-deploy
echo 'luna ALL=(root) NOPASSWD: /usr/bin/systemctl restart vibe-poker' > /tmp/vibe-poker-sudoers.$$
visudo -cf /tmp/vibe-poker-sudoers.$$
install -m 440 -o root -g root /tmp/vibe-poker-sudoers.$$ "$f"
rm -f /tmp/vibe-poker-sudoers.$$
echo "ok: $f"
