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

### 🏆 Ranking System
Experience a professional leaderboard system that tracks dominance across the years.
- **Yearly Sections**: Segmented rankings showing winners for each competitive season.
- **🌍 Global Leaderboard**: An aggregate "All-Time" ranking section at the bottom to identify the true legends.
- **🤝 Competition Logic**: Fair ranking for ties (e.g., if two players share 1st, the next is 3rd), ensuring every win counts.
- **Privacy Focus**: Ability to hide specific years (like "2000") from the public leaderboard while keeping the data for player stats.

### 👥 Player Management
- **Custom Avatars**: Integration for personalized player photos or sleek generic icons.
- **Player Profiles**: Click any player to open a detailed modal showing their total trophy count and Hall of Fame entries.
- **Dynamic Roster**: Add manual guest players on the fly during a game session.

### 🃏 The "Game" Dashboard
The nerve center of your poker night:

- **📢 Live Blinds**: Instant display of Small Blind and Big Blind values based on a selectable base.
- **💰 Prize Calculator**: 
    - Real-time calculation of the **Total Pot** based on Add-ons and Buy-in multiplier.
    - Automatic prize distribution: **1st Place (70%)** and **2nd Place (30%)** with smart rounding.
- **📍 Add-on Tracker**: Single-tap tracking for re-buys and add-ons. Players marked as "OUT" are automatically moved to the bottom and dimmed.

### ⭐ Hall of Fame
A dedicated space for the most rare and memorable hands in your group's history. Only the best Royal Flushes and Quad Tens make it here!

---

## 🛠️ Technical Details

- **Frontend**: Pure HTML5, CSS3 (Vanilla), and Modern JavaScript (ES6+).
- **Aesthetics**: Custom-designed "Poker Felt" theme with glassmorphism effects and vibrant gradients.
- **Responsive**: Mobile-first design. On small screens, the navbar collapses into an icon-only mode with tiny page labels for maximum space.
- **Persistence**: All live game data (blinds, add-ons, guest players) is persisted in `localStorage`. You can refresh the page or return later without losing your session.
- **Server**: Node.js + Express (`server/`), serving the static pages in `public/` and a small JSON API under `/api`.
- **Data**: Redis. Everything the app stores lives under the `vibe-poker:` key prefix (hashes `players`, `games`, `hof`, plus `admins` and short-lived `session:*` keys), so the same Redis can host other apps.
- **Admin**: Only admins can change data. Admins are e-mail + password; the password is stored as a salted scrypt hash in Redis (never in git or `.env`). Login creates an opaque server-side session (HttpOnly, SameSite=Strict cookie, 8 h), logins are rate limited per IP, every write endpoint requires the session and all input is validated on the server.
- **Deploy**: dedicated server "luna", same flow as the other apps there: `ssh vibe-poker-deploy` runs `deploy/deploy.sh` (git fast-forward, `npm ci` if the lock changed, systemd restart, health check). Cloudflare Tunnel exposes it. See `deploy/DEPLOY.md`.

---

## 📂 Project Structure

- `public/index.html`, `public/admin.html`: the app and the admin pages.
- `public/ranking.css`: the design system.
- `public/api.js`: browser client for the `/api` endpoints.
- `server/`: `index.js` (boot), `app.js` (routes), `store.js` (Redis data + validation), `auth.js` (admin login and sessions).
- `scripts/`: `create-admin.js`, `import-firebase.js` (one-off migration).
- `deploy/`: server-side deploy script, systemd unit and the setup guide. `.github/workflows/`: secrets scan.
- `test/`: integration tests (`npm test`, needs a Redis).

---

## 🚦 Getting Started

1. `npm install`
2. `cp .env.example .env` and adjust it (Redis URL, port).
3. `npm run create-admin -- you@example.com` (asks for the password; stored hashed in Redis).
4. `npm start` and open http://127.0.0.1:3100 (admin at `/admin`).

### Migrating the data from Firebase (one time)

Put `FIREBASE_DB_URL` in `.env`, then `npm run import-firebase` (use `-- --dry-run` to only count). Ids are kept.

---

## 🔒 Security (public repository)

- No secret is ever committed: configuration comes from `.env` (git-ignored; `.env.example` only has placeholders), admin passwords live hashed in Redis, the deploy key is a dedicated SSH key kept on the developer machine, restricted on the server to the deploy script (nothing deploy-related is stored in GitHub).
- A gitleaks workflow scans every push and pull request. Enable GitHub secret scanning and push protection in the repository settings too.
- Redis must listen only on localhost (or be firewalled) and, if possible, require a password (`REDIS_URL=redis://:password@127.0.0.1:6379`).
- Serve the site over HTTPS (Cloudflare Tunnel); the session cookie gets the `Secure` flag automatically behind the proxy with `TRUST_PROXY=1`.

---

*Built with ❤️ for the love of the game.*
