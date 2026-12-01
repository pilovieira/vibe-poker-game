# Deploy on luna (same mechanism as xpto-tools and luna-gestao)

No secrets in this file. The server is `luna` (192.168.0.21, user `luna`), reachable only from the local network.

## How it works
- The app lives in a clone at `/home/luna/projects/vibe-poker-game` (public repo, so it is cloned over https, no key needed).
- A dedicated SSH key (`vibe-poker-deploy`) can only run the deploy script. From the dev machine: `ssh vibe-poker-deploy`
  (deploy), `ssh vibe-poker-deploy status`, `ssh vibe-poker-deploy rollback`.
- The script refuses to run if the clone has local changes, does `git fetch` + `merge --ff-only`, `npm ci` only when
  `package-lock.json` changed, takes a best-effort Redis `BGSAVE`, restarts the service with `sudo -n systemctl` and checks
  `/healthz`, `/` and `/api/games`. Rollback goes back to the previous commit (Redis data is not touched).
- Port 1519, systemd unit `vibe-poker`, Cloudflare Tunnel route to `http://localhost:1519`.

## One-time setup

On the dev machine (pilopc):
```bash
ssh-keygen -t ed25519 -f ~/.ssh/vibe-poker-deploy -C vibe-poker-deploy -N ""
cat >> ~/.ssh/config <<'EOF'
Host vibe-poker-deploy
  HostName 192.168.0.21
  User luna
  IdentityFile ~/.ssh/vibe-poker-deploy
  IdentitiesOnly yes
EOF
cat ~/.ssh/vibe-poker-deploy.pub      # to paste on the server below
```

On luna (`ssh luna`; `sudo` asks for the password in a normal terminal):
```bash
cd ~/projects && git clone https://github.com/pilovieira/vibe-poker-game.git
cd vibe-poker-game && npm ci --omit=dev
cp .env.example .env && chmod 600 .env && nano .env     # REDIS_URL (with password if the Redis has one), TRUST_PROXY=1

# 1) deploy script outside the clone (a git pull must never change what the key may run)
mkdir -p ~/projects/vibe-poker-ops && cp deploy/deploy.sh ~/projects/vibe-poker-ops/deploy.sh && chmod 700 ~/projects/vibe-poker-ops/deploy.sh

# 2) restrict the deploy key to that script: add ONE line to ~/.ssh/authorized_keys
#    command="/home/luna/projects/vibe-poker-ops/deploy.sh",no-port-forwarding,no-X11-forwarding,no-agent-forwarding,no-pty ssh-ed25519 AAAA... vibe-poker-deploy

# 3) systemd unit and passwordless restart (only this command)
sudo cp deploy/vibe-poker.service /etc/systemd/system/ && sudo systemctl daemon-reload && sudo systemctl enable vibe-poker
echo 'luna ALL=(root) NOPASSWD: /usr/bin/systemctl restart vibe-poker' | sudo tee /etc/sudoers.d/vibe-poker && sudo chmod 440 /etc/sudoers.d/vibe-poker && sudo visudo -c

# 4) admin and data
npm run create-admin -- seu@email                     # asks the password, stored hashed in Redis
echo 'FIREBASE_DB_URL=https://<project>.firebaseio.com' >> .env
npm run import-firebase -- --dry-run && npm run import-firebase
sed -i '/^FIREBASE_DB_URL=/d' .env                    # no longer needed

sudo systemctl start vibe-poker && curl -s http://127.0.0.1:1519/healthz
```

Cloudflare (dashboard, the tunnel is token-managed): add a public hostname for this app pointing to `http://localhost:1519`.
No Cloudflare Access in front: the app has its own admin login.

## Day to day
Merge to `main`, then `ssh vibe-poker-deploy`. Never edit code on the server (the deploy refuses with local changes).

## Redis
It already runs on luna. The app only touches keys `vibe-poker:*`; never run `FLUSHALL`. Make sure it listens on
127.0.0.1 only, has persistence on (`appendonly yes`) and, if it has a password, put it in `REDIS_URL`.
Rollback does not undo data changes.
