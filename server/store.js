// Redis data layer. Everything lives in hashes under the "vibe-poker" prefix:
//   <p>:players, <p>:games, <p>:hof   id -> JSON document (the id is the hash field)
// Games and Hall of Fame entries reference players by player id. All validation lives here.
const crypto = require('crypto');

const DATE_RE = /^\d{2}\/\d{2}\/\d{4}$/;
const MAX_AVATAR_LENGTH = 200 * 1024;

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const bad = message => new HttpError(400, message);

function createStore(client, prefix = 'vibe-poker') {
  const key = name => `${prefix}:${name}`;
  const newId = () => crypto.randomBytes(8).toString('hex');

  async function list(kind) {
    const all = await client.hGetAll(key(kind));
    return Object.entries(all).map(([id, json]) => ({ id, ...JSON.parse(json) }));
  }

  async function put(kind, id, doc) {
    await client.hSet(key(kind), id, JSON.stringify(doc));
  }

  async function exists(kind, id) {
    return client.hExists(key(kind), id);
  }

  function checkDate(date) {
    if (!date || !DATE_RE.test(date)) throw bad('Date must be in format DD/MM/YYYY.');
    const [d, m, y] = date.split('/').map(Number);
    const real = new Date(Date.UTC(y, m - 1, d));
    if (real.getUTCFullYear() !== y || real.getUTCMonth() !== m - 1 || real.getUTCDate() !== d) {
      throw bad('Date does not exist.');
    }
  }

  // Save (create or update) a player. `avatar`: undefined = keep, null = remove, string = data URL.
  async function savePlayer({ id, name, bio, avatar }) {
    name = String(name || '').trim();
    if (!name) throw bad('Player name is required.');
    if (name.length > 60) throw bad('Player name is too long.');
    bio = String(bio || '').trim();
    if (bio.length > 500) throw bad('Profile is too long.');
    if (typeof avatar === 'string' && (!avatar.startsWith('data:image/') || avatar.length > MAX_AVATAR_LENGTH)) {
      throw bad('Invalid avatar.');
    }

    const players = await list('players');
    if (players.some(p => p.id !== id && p.name.toLowerCase() === name.toLowerCase())) {
      throw bad('Player already exists.');
    }
    const current = id && players.find(p => p.id === id);
    if (id && !current) throw new HttpError(404, 'Player not found.');

    const doc = { name, bio };
    const keep = current && current.avatar;
    if (avatar === undefined && keep) doc.avatar = keep;
    else if (typeof avatar === 'string') doc.avatar = avatar;

    const pid = id || newId();
    await put('players', pid, doc);
    return pid;
  }

  // `entries`: [{ id, addons }] - who played and how many buy-ins/add-ons each one made (>= 1).
  // With `id` it replaces that game (edit), otherwise it creates a new one.
  async function saveGame({ id, date, winner1, winner2, buyin, entries = [] }) {
    if (!date || !winner1) throw bad('Date and 1st place winner are required.');
    checkDate(date);
    if (winner2 && winner1 === winner2) throw bad('The 1st and 2nd place cannot be the same person.');
    if (id && !(await exists('games', id))) throw new HttpError(404, 'Game not found.');

    const playerIds = new Set((await list('players')).map(p => p.id));
    if (!playerIds.has(winner1) || (winner2 && !playerIds.has(winner2))) throw bad('Unknown player.');

    const game = { date, winner1, winner2: winner2 || null };
    if (entries.length) {
      const ids = entries.map(e => e.id);
      if (new Set(ids).size !== ids.length) throw bad('Duplicated player in the game.');
      if (ids.some(pid => !playerIds.has(pid))) throw bad('Unknown player.');
      if (!ids.includes(winner1) || (winner2 && !ids.includes(winner2))) {
        throw bad('Winners must be among the game players.');
      }
      if (entries.some(e => !Number.isInteger(e.addons) || e.addons < 1)) {
        throw bad('Each player needs at least 1 buy-in.');
      }
      if (!(Number(buyin) > 0)) throw bad('Buy-in must be greater than zero.');
      game.buyin = Number(buyin);
      game.players = Object.fromEntries(entries.map(e => [e.id, e.addons]));
    }
    const gid = id || newId();
    await put('games', gid, game);
    return gid;
  }

  async function addHof({ playerId, date, hand }) {
    hand = String(hand || '').trim();
    if (!playerId || !date || !hand) throw bad('Player, date and hand are required.');
    checkDate(date);
    if (hand.length > 200) throw bad('Hand is too long.');
    if (!(await exists('players', playerId))) throw bad('Unknown player.');
    const id = newId();
    await put('hof', id, { playerId, date, hand });
    return id;
  }

  const remove = kind => async id => {
    if (!(await client.hDel(key(kind), id))) throw new HttpError(404, 'Not found.');
  };

  return {
    prefix,
    key,
    listPlayers: () => list('players'),
    listGames: () => list('games'),
    listHof: () => list('hof'),
    savePlayer,
    saveGame,
    addHof,
    deleteGame: remove('games'),
    deleteHof: remove('hof')
  };
}

module.exports = { createStore, HttpError };
