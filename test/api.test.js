// Integration tests against a real Redis (REDIS_URL, default local). Skipped when Redis is not reachable.
// Uses a throwaway key prefix and cleans up after itself.
const test = require('node:test');
const assert = require('node:assert');
const { createClient } = require('redis');
const { createStore } = require('../server/store');
const { createAuth } = require('../server/auth');
const { createApp } = require('../server/app');

const PREFIX = `vp-test-${process.pid}`;

async function setup(t) {
  const client = createClient({ url: process.env.REDIS_URL || 'redis://127.0.0.1:6379', socket: { reconnectStrategy: false } });
  client.on('error', () => {});
  try {
    await client.connect();
  } catch {
    t.skip('Redis not available');
    return null;
  }
  const auth = createAuth(client, PREFIX);
  await auth.setAdmin('Admin@Example.com', 'correct horse battery');
  const server = createApp({ store: createStore(client, PREFIX), auth }).listen(0, '127.0.0.1');
  await new Promise(r => server.once('listening', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  t.after(async () => {
    server.close();
    const keys = await client.keys(`${PREFIX}:*`);
    if (keys.length) await client.del(keys);
    await client.quit();
  });
  let cookie = '';
  const call = async (method, path, body) => {
    const res = await fetch(base + path, {
      method,
      headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(cookie ? { Cookie: cookie } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      redirect: 'manual'
    });
    const set = res.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    let data = null;
    try { data = await res.json(); } catch { /* not json */ }
    return { status: res.status, data, res };
  };
  return { call };
}

test('writes need an admin session, reads are public', async t => {
  const s = await setup(t);
  if (!s) return;
  assert.strictEqual((await s.call('GET', '/api/players')).status, 200);
  assert.strictEqual((await s.call('POST', '/api/players', { name: 'Ana' })).status, 401);
  assert.strictEqual((await s.call('POST', '/api/login', { email: 'admin@example.com', password: 'wrong' })).status, 401);
  assert.strictEqual((await s.call('POST', '/api/login', { email: 'ADMIN@example.com', password: 'correct horse battery' })).status, 200);
  assert.strictEqual((await s.call('GET', '/api/me')).data.email, 'admin@example.com');
  assert.strictEqual((await s.call('POST', '/api/logout', {})).status, 200);
  assert.strictEqual((await s.call('GET', '/api/me')).status, 401);
});

test('players, games and hall of fame', async t => {
  const s = await setup(t);
  if (!s) return;
  await s.call('POST', '/api/login', { email: 'admin@example.com', password: 'correct horse battery' });

  const ana = (await s.call('POST', '/api/players', { name: 'Ana', bio: 'hi' })).data.id;
  const bia = (await s.call('POST', '/api/players', { name: 'Bia' })).data.id;
  assert.strictEqual((await s.call('POST', '/api/players', { name: 'ana' })).status, 400, 'duplicate name');
  await s.call('POST', '/api/players', { id: ana, name: 'Ana', avatar: 'data:image/jpeg;base64,AAAA' });
  await s.call('POST', '/api/players', { id: ana, name: 'Ana Maria' });
  const players = (await s.call('GET', '/api/players')).data;
  assert.strictEqual(players.find(p => p.id === ana).avatar, 'data:image/jpeg;base64,AAAA', 'avatar kept when undefined');
  assert.strictEqual((await s.call('POST', '/api/players', { name: 'X', avatar: 'javascript:alert(1)' })).status, 400);

  const entries = [{ id: ana, addons: 2 }, { id: bia, addons: 1 }];
  const good = { date: '16/11/2026', winner1: ana, winner2: bia, buyin: 10, entries };
  assert.strictEqual((await s.call('POST', '/api/games', { ...good, date: '31/02/2026' })).status, 400, 'impossible date');
  assert.strictEqual((await s.call('POST', '/api/games', { ...good, winner2: ana })).status, 400, 'same winners');
  assert.strictEqual((await s.call('POST', '/api/games', { ...good, entries: [entries[0]] })).status, 400, 'winner not in list');
  assert.strictEqual((await s.call('POST', '/api/games', { ...good, entries: [{ id: ana, addons: 0 }, entries[1]] })).status, 400);
  const gid = (await s.call('POST', '/api/games', good)).data.id;
  await s.call('POST', '/api/games', { id: gid, ...good, buyin: 20 });
  const games = (await s.call('GET', '/api/games')).data;
  assert.strictEqual(games.length, 1);
  assert.deepStrictEqual(games[0].players, { [ana]: 2, [bia]: 1 });
  assert.strictEqual(games[0].buyin, 20);
  const old = (await s.call('POST', '/api/games', { date: '01/01/2025', winner1: ana })).data.id;
  assert.strictEqual((await s.call('GET', '/api/games')).data.find(g => g.id === old).players, undefined);

  const hid = (await s.call('POST', '/api/hof', { playerId: ana, date: '02/03/2026', hand: 'Royal Flush' })).data.id;
  assert.strictEqual((await s.call('GET', '/api/hof')).data.length, 1);
  assert.strictEqual((await s.call('DELETE', '/api/hof/' + hid)).status, 200);
  assert.strictEqual((await s.call('DELETE', '/api/games/' + gid)).status, 200);
  assert.strictEqual((await s.call('DELETE', '/api/games/' + gid)).status, 404);
});

test('static pages and redirects', async t => {
  const s = await setup(t);
  if (!s) return;
  assert.strictEqual((await s.call('GET', '/')).status, 200);
  assert.strictEqual((await s.call('GET', '/admin')).status, 200);
  assert.strictEqual((await s.call('GET', '/login')).status, 301);
  assert.strictEqual((await s.call('GET', '/api/nope')).status, 404);
});
