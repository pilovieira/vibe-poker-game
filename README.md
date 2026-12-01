# 🃏 Vibe Poker Tracker

> **🤖 0.1% Human Oversight, 99.9% Artificial Intelligence (and 100% bluffing)**
> 
> This application was forged in the silicon silicon heart of a Large Language Model. While the human user provided the "vibe" and the occasional "hey, make that button shinier!", the AI handled the heavy lifting—writing the CSS that makes your mobile screen look like a high-stakes Vegas felt and JS logic that calculates pots faster than you can say "all-in."
>
> We asked the AI to build the ultimate poker companion, and it only tried to take a 5% rake once. If you find a bug, consider it a "hidden feature" added by the AI to keep you on your toes. It's not a glitch; it's a strategic misdirection.

---

A premium, mobile-responsive web application designed to manage, track, and celebrate your poker nights. From live blinds to all-time rankings, this app is the ultimate companion for your home games.

![Aesthetic](https://img.shields.io/badge/Design-Premium-gold)
![Status](https://img.shields.io/badge/Status-Live-success)
![Platform](https://img.shields.io/badge/Platform-Web--Responsive-blue)

---

## 🚀 Interactive Features

The app has five tabs: **Ranking**, **Players**, **Game**, **History** and **Hall of Fame**.

### 🏆 Ranking System
A leaderboard that tracks dominance across the years.
- **Yearly Sections**: one ranking per season, with a **📜 History** button that lists every winner of that year.
- **Win / Rate / Buy switch**: each year can be ranked by **wins**, by **win rate** (wins ÷ games played, shown as `4/16 · 25%`, players with no win are left out) or by **buy-ins** (who paid for the most buy-ins and add-ons). Rate and Buy only exist for years that have the players list of each game (2026 onwards); older years only know the winners.
- **🌍 Global Leaderboard**: an all-time ranking of wins at the bottom.
- **🤝 Competition Logic**: fair ranking for ties (if two players share 1st, the next is 3rd).
- **Relative bars**: every row has a bar that shows how far it is from the leader.
- **Privacy Focus**: specific years (like "2000") can be hidden from the public leaderboard while keeping the data for player stats.

### 👥 Players
- **Custom Avatars**: players have a photo (or a generic icon), stored as a small image inside Redis (see below).
- **Player Profiles**: click any player to open a modal with their bio, total wins and Hall of Fame entries.

### 🃏 The "Game" Dashboard
The nerve center of the poker night. It is a live scratchpad kept in the browser (`localStorage`), so you can refresh or come back later without losing the session:
- **📢 Live Blinds**: Small Blind and Big Blind from a selectable base, with quick +/- buttons.
- **💰 Prize Calculator**: total pot from the buy-ins/add-ons and the buy-in value; **1st place gets 70%** (rounded up to a multiple of 10) and **2nd place gets the rest**.
- **📍 Add-on Tracker**: single-tap counters for buy-ins and add-ons per player; players marked as "OUT" go to the bottom, dimmed. Guest players can be added on the fly, and the player list and the pot summary can be shared or copied.

### 📜 History
Every game ever played, one page per year: date, 🥇 and 🥈 with the prize each one took, buy-in, pot, chips and who played (with `×N` for multiple buy-ins). Games from before the players list existed show only the winners.

### ⭐ Hall of Fame
A dedicated space for the rarest and most memorable hands in the group's history (Royal Flush, Straight Flush, Four of a Kind...), shown with the four suits as emoji.

### ⚙️ Admin
Available at `/admin` after logging in. Only admins can change anything:
- **Players Manager**: create and edit players, bio and avatar (cropped to a square and compressed in the browser).
- **Games Manager**: register a game with date, buy-in, who played and how many buy-ins/add-ons each one made, and the 1st and 2nd place, with a live preview of the pot split. Games can be edited and deleted, one page per year. The players list is optional, which keeps the old winners-only games valid.
- **Hall of Fame Manager**: add and remove entries.

---

## 🛠️ Technical Details

- **Frontend**: pure HTML5, CSS3 and modern JavaScript, no framework and no build step. Fonts (Inter and Playfair Display) come from Google Fonts.
- **Design**: "Midnight Casino" theme (dark felt, glass cards, gold and emerald accents) shared by the app and the admin through `public/ranking.css`.
- **Responsive**: mobile-first. On phones the menu is a bottom tab bar and the modals slide up as sheets; on desktop the menu is a floating pill at the top.
- **Server**: Node.js + Express (`server/`) serving the static pages in `public/` and a small JSON API under `/api`.
- **Data**: Redis. Everything the app stores lives under the `vibe-poker:` key prefix (hashes `players`, `games` and `hof`, plus `admins` and short-lived `session:*` keys), so the same Redis can host other apps. A game is `{ date, winner1, winner2, buyin, players: { playerId: buyIns } }`, and games and Hall of Fame entries reference players by id.
- **Avatars**: stored inside the player document as a base64 JPEG (256×256, at most 200 KB), not as files. Backing up Redis backs up the photos.
- **Admin security**: admins are e-mail + password; the password is a salted scrypt hash in Redis (never in git or `.env`). Login creates an opaque server-side session (HttpOnly, SameSite=Strict cookie, 8 h), logins are rate limited per IP, every write endpoint requires the session and all input is validated on the server.
- **Deploy**: dedicated server "luna", same flow as the other apps there: `ssh vibe-poker-deploy` runs the server-side `deploy.sh` (git fast-forward, `npm ci` if the lock changed, Redis snapshot, systemd restart, health check); `ssh vibe-poker-deploy status` shows the state and `rollback` goes back to the previous commit (data is not touched). Cloudflare Tunnel exposes it. See `deploy/DEPLOY.md`.

### API

| Method | Path | Access |
| --- | --- | --- |
| `GET` | `/api/players`, `/api/games`, `/api/hof` | public |
| `POST` | `/api/login`, `/api/logout`; `GET` `/api/me` | session |
| `POST` | `/api/players`, `/api/games`, `/api/hof` | admin |
| `DELETE` | `/api/games/:id`, `/api/hof/:id` | admin |

`GET /healthz` is used by the deploy health check.

---

## 📂 Project Structure

- `public/index.html`, `public/admin.html`: the app and the admin pages.
- `public/ranking.css`, `public/admin.css`: the design system and the admin additions.
- `public/api.js`: browser client for the `/api` endpoints.
- `server/`: `index.js` (boot), `app.js` (routes), `store.js` (Redis data and validation), `auth.js` (admin login and sessions).
- `scripts/`: `create-admin.js` and `import-firebase.js` (one-off migration from the old Firebase database; delete it when no longer needed).
- `deploy/`: server-side `deploy.sh`, `install.sh`, `sudoers.sh`, the systemd unit and the setup guide `DEPLOY.md`.
- `.github/workflows/`: secrets scan.
- `test/`: integration tests.

---

## 🚦 Getting Started

1. `npm install`
2. `cp .env.example .env` and adjust it (Redis URL, port).
3. `npm run create-admin -- you@example.com` (asks for the password; stored hashed in Redis).
4. `npm start` and open http://127.0.0.1:1519 (admin at `/admin`).
5. `npm test` runs the integration tests against a Redis (`REDIS_URL`, default local); they are skipped when there is none.

A Redis on `127.0.0.1:6379` is required.

### Migrating the data from Firebase (one time, already done)

The app used to live on Firebase. To import that data again, put `FIREBASE_DB_URL` in `.env` and run `npm run import-firebase` (`-- --dry-run` only counts). Ids are kept and existing records with the same id are overwritten.

---

## 🔒 Security (public repository)

- No secret is ever committed: configuration comes from `.env` (git-ignored; `.env.example` only has placeholders), admin passwords live hashed in Redis, the deploy key is a dedicated SSH key kept on the developer machine, restricted on the server to the deploy script (nothing deploy-related is stored in GitHub).
- A gitleaks workflow scans every push and pull request. Enable GitHub secret scanning and push protection in the repository settings too.
- Redis must listen only on localhost (or be firewalled) and, if possible, require a password (`REDIS_URL=redis://:password@127.0.0.1:6379`).
- Serve the site over HTTPS (Cloudflare Tunnel); the session cookie gets the `Secure` flag automatically behind the proxy with `TRUST_PROXY=1`.

---

*Built with ❤️ for the love of the game.*
