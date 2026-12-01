// One-off import of the current data from the Firebase Realtime Database (public read) into Redis,
// keeping every id so games and Hall of Fame entries keep pointing to the right players.
// Needs FIREBASE_DB_URL in .env (the old database URL is not kept in the repo).
//   npm run import-firebase                (writes to Redis)
//   npm run import-firebase -- --dry-run   (only prints the counts)
// Delete this script once the migration is done.
require('dotenv').config();
const { createClient } = require('redis');

if (!process.env.FIREBASE_DB_URL) {
  console.error('Set FIREBASE_DB_URL in .env (e.g. https://<project>.firebaseio.com).');
  process.exit(1);
}
const DB_URL = process.env.FIREBASE_DB_URL.replace(/\/$/, '');
const FIREBASE_ROOT = 'vibe-poker';
const MAP = { players: 'players', games: 'games', hall_of_fame: 'hof' };

async function fetchNode(name) {
  const res = await fetch(`${DB_URL}/${FIREBASE_ROOT}/${name}.json`);
  if (!res.ok) throw new Error(`Firebase ${name}: HTTP ${res.status}`);
  return (await res.json()) || {};
}

(async () => {
  const dryRun = process.argv.includes('--dry-run');
  const prefix = process.env.REDIS_PREFIX || 'vibe-poker';
  const client = dryRun ? null : createClient({ url: process.env.REDIS_URL || 'redis://127.0.0.1:6379' });
  if (client) await client.connect();

  for (const [fbName, kind] of Object.entries(MAP)) {
    const docs = await fetchNode(fbName);
    const entries = Object.entries(docs);
    console.log(`${fbName}: ${entries.length} records`);
    if (client && entries.length) {
      await client.hSet(`${prefix}:${kind}`, Object.fromEntries(entries.map(([id, doc]) => [id, JSON.stringify(doc)])));
    }
  }
  if (client) await client.quit();
  console.log(dryRun ? 'Dry run, nothing written.' : 'Import done.');
})().catch(err => {
  console.error(err.message);
  process.exit(1);
});
