# Deploy on luna (same mechanism as xpto-tools and luna-gestao)

No secrets in this file. The server is `luna` (192.168.0.21, user `luna`), reachable only from the local network.

## How it works
- The app lives in a clone at `/home/luna/projects/vibe-poker-game`, branch `main` (public repo, so https works without a key).
- Everything operational lives outside the clone in `/home/luna/projects/vibe-poker-ops/`: `deploy.sh`, `sudoers.sh`,
  `install.sh`, `vibe-poker.service` (copied from `deploy/`) and `state/` (lock and the previous commit for rollback).
- A dedicated SSH key (`vibe-poker-deploy`) can only run `deploy.sh` (`command=`, `restrict`, local network only).
  From the dev machine: `ssh vibe-poker-deploy` (deploy), `ssh vibe-poker-deploy status`, `ssh vibe-poker-deploy rollback`.
- The script refuses to run if the clone has local changes, does `git fetch` + `merge --ff-only`, `npm ci` only when
  `package.json` / `package-lock.json` changed, takes a best-effort Redis `BGSAVE`, restarts with `sudo -n systemctl` and
  checks `/healthz` and `/api/games`. Rollback goes back to the previous commit (Redis data is not touched).
- Port 1519, systemd unit `vibe-poker`, Cloudflare Tunnel route to `http://localhost:1519`.

## One-time setup

Dev machine (pilopc):
```bash
ssh-keygen -t ed25519 -f ~/.ssh/vibe-poker-deploy -C vibe-poker-deploy -N ""
cat >> ~/.ssh/config <<'EOF'
Host vibe-poker-deploy
  HostName 192.168.0.21
  User luna
  IdentityFile ~/.ssh/vibe-poker-deploy
  IdentitiesOnly yes
EOF
```

Luna (`ssh luna`):
```bash
cd ~/projects && git clone https://github.com/pilovieira/vibe-poker-game.git     # already done
mkdir -p ~/projects/vibe-poker-ops/state
cp ~/projects/vibe-poker-game/deploy/{deploy.sh,sudoers.sh,install.sh,vibe-poker.service} ~/projects/vibe-poker-ops/
chmod 700 ~/projects/vibe-poker-ops/*.sh

# .env (600), see .env.example: PORT=1519, REDIS_URL=redis://127.0.0.1:6379, TRUST_PROXY=1
# authorized_keys: ONE line for the deploy key
#   command="/home/luna/projects/vibe-poker-ops/deploy.sh",restrict,from="192.168.0.0/24" ssh-ed25519 AAAA... vibe-poker-deploy
```

After the PR is merged to `main` (the clone must be on the new code):
```bash
cd ~/projects/vibe-poker-game && git pull --ff-only && npm ci --omit=dev
sudo ~/projects/vibe-poker-ops/sudoers.sh          # passwordless restart of vibe-poker only
npm run create-admin -- seu@email                  # asks the password, stored hashed in Redis
echo 'FIREBASE_DB_URL=https://<project>.firebaseio.com' >> .env
npm run import-firebase -- --dry-run && npm run import-firebase
sed -i '/^FIREBASE_DB_URL=/d' .env                 # no longer needed
sudo ~/projects/vibe-poker-ops/install.sh          # installs the unit, starts it, checks /healthz
```

Cloudflare (dashboard, the tunnel is token-managed): add a public hostname for this app pointing to `http://localhost:1519`.
No Cloudflare Access in front: the app has its own admin login.

## Day to day
Merge to `main`, then `ssh vibe-poker-deploy`. Never edit code on the server (the deploy refuses with local changes).

## Redis
It already runs on luna. The app only touches keys `vibe-poker:*`; never run `FLUSHALL`. Make sure it listens on
127.0.0.1 only and has persistence on (`appendonly yes`). If it gets a password, put it in `REDIS_URL` (and `redis-cli`
in `deploy.sh` will then need it too).
