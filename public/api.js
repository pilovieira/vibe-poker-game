// Browser client for the Node + Redis API (same surface the pages used with the old Firebase layer).
// Reads are public; writes need an admin session (HttpOnly cookie set by /api/login).

const dateKey = d => d.split('/').reverse().join('');

async function request(method, path, body) {
  const res = await fetch('/api' + path, {
    method,
    headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
    credentials: 'same-origin'
  });
  let data = null;
  try { data = await res.json(); } catch { /* empty body */ }
  if (!res.ok) {
    const err = new Error((data && data.error) || res.statusText);
    if (res.status === 401 || res.status === 403) err.code = 'permission_denied';
    throw err;
  }
  return data;
}

// ---- reads (public) -----------------------------------------------------
// Players: { id, name, bio, avatar } sorted by name. `avatar` is a small data URL (or null).
export async function getPlayers() {
  return (await request('GET', '/players'))
    .map(p => ({ bio: '', avatar: null, ...p }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

// Pot rules (same as the live Game tab): every buy-in/add-on costs `buyin`, each is worth 5000 chips,
// 1st gets 70% rounded up to a multiple of 10 and 2nd gets the rest.
export function calcPot(buyin, entries) {
  const addons = entries.reduce((sum, e) => sum + e.addons, 0);
  const pot = addons * (Number(buyin) || 0);
  const first = Math.ceil((pot * 0.7) / 10) * 10;
  return { addons, chips: addons * 5000, pot, first, second: pot - first };
}

// Games: { id, date, buyin, winner1, winner2 (player ids), winner1Name, winner2Name,
//          entries: [{ id, name, addons }] (empty for old games), prizes: calcPot() or null }
export async function getGames(players) {
  players = players || await getPlayers();
  const names = Object.fromEntries(players.map(p => [p.id, p.name]));
  return (await request('GET', '/games'))
    .map(g => {
      const entries = Object.entries(g.players || {})
        .map(([id, addons]) => ({ id, name: names[id] || '?', addons }))
        .sort((a, b) => a.name.localeCompare(b.name));
      return {
        ...g,
        winner1Name: names[g.winner1] || '?',
        winner2Name: g.winner2 ? (names[g.winner2] || '?') : null,
        entries,
        prizes: entries.length ? calcPot(g.buyin, entries) : null
      };
    })
    .sort((a, b) => dateKey(a.date).localeCompare(dateKey(b.date)));
}

// Hall of Fame: { id, playerId, name, date, hand }
export async function getHof(players) {
  players = players || await getPlayers();
  const names = Object.fromEntries(players.map(p => [p.id, p.name]));
  return (await request('GET', '/hof'))
    .map(h => ({ ...h, name: names[h.playerId] || '?' }))
    .sort((a, b) => dateKey(b.date).localeCompare(dateKey(a.date)));
}

// ---- writes (admin only, enforced by the server) ----------------------------
// Save (create or update) a player. `avatar`: undefined = keep, null = remove, string = data URL.
export async function savePlayer({ id, name, bio, avatar }) {
  return (await request('POST', '/players', { id, name, bio, avatar })).id;
}

// `entries`: [{ id, addons }] - who played and how many buy-ins/add-ons each one made (>= 1).
// With `id` it replaces that game (edit), otherwise it creates a new one.
export async function saveGame(game) {
  return (await request('POST', '/games', game)).id;
}

export const deleteGame = id => request('DELETE', '/games/' + encodeURIComponent(id));

export async function addHof({ playerId, date, hand }) {
  return (await request('POST', '/hof', { playerId, date, hand })).id;
}

export const deleteHof = id => request('DELETE', '/hof/' + encodeURIComponent(id));

// Center-crops an image File to a square and returns a small JPEG data URL.
export function resizeAvatar(file, size = 256) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const side = Math.min(img.width, img.height);
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = size;
      canvas.getContext('2d').drawImage(
        img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, size, size);
      URL.revokeObjectURL(img.src);
      resolve(canvas.toDataURL('image/jpeg', 0.85));
    };
    img.onerror = () => reject(new Error('Could not read image.'));
    img.src = URL.createObjectURL(file);
  });
}

// ---- auth ----------------------------------------------------------------
let user = null;

export async function login(email, password) {
  user = await request('POST', '/login', { email, password });
  return { user };
}

export async function logout() {
  user = null;
  await request('POST', '/logout', {});
}

export const currentUser = () => user;

// Resolves with the current user (or null) once the session has been checked.
export async function whenAuthReady() {
  try {
    user = await request('GET', '/me');
  } catch {
    user = null;
  }
  return user;
}

// Only admins can sign in, so any signed-in user is an admin.
export async function isAdmin(u) {
  return !!u;
}
