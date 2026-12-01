require('dotenv').config();
const { createClient } = require('redis');
const { createStore } = require('./store');
const { createAuth } = require('./auth');
const { createApp } = require('./app');

async function main() {
  const prefix = process.env.REDIS_PREFIX || 'vibe-poker';
  const client = createClient({ url: process.env.REDIS_URL || 'redis://127.0.0.1:6379' });
  client.on('error', err => console.error('Redis error:', err.message));
  await client.connect();

  const app = createApp({
    store: createStore(client, prefix),
    auth: createAuth(client, prefix),
    trustProxy: process.env.TRUST_PROXY === '1'
  });

  const port = Number(process.env.PORT) || 1519;
  const host = process.env.HOST || '127.0.0.1';
  const server = app.listen(port, host, () => console.log(`Vibe Poker listening on http://${host}:${port}`));

  const shutdown = () => server.close(() => client.quit().then(() => process.exit(0)));
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
