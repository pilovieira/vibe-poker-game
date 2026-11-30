// Admin authentication: email + scrypt-hashed password (hash stored in Redis, never in env or git),
// opaque session tokens kept in Redis, delivered as an HttpOnly SameSite=Strict cookie.
const crypto = require('crypto');
const { promisify } = require('util');
const { HttpError } = require('./store');

const scrypt = promisify(crypto.scrypt);
const COOKIE = 'vp_session';
const SESSION_TTL_S = 8 * 60 * 60;
const LOGIN_WINDOW_S = 15 * 60;
const LOGIN_MAX_ATTEMPTS = 10;

async function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const hash = await scrypt(password, salt, 64);
  return `scrypt$${salt.toString('hex')}$${hash.toString('hex')}`;
}

async function checkPassword(password, stored) {
  const [scheme, saltHex, hashHex] = String(stored || '').split('$');
  // With an unknown user we still burn the same CPU time, so timing doesn't reveal which emails exist.
  const salt = scheme === 'scrypt' ? Buffer.from(saltHex, 'hex') : Buffer.alloc(16);
  const expected = scheme === 'scrypt' ? Buffer.from(hashHex, 'hex') : Buffer.alloc(64);
  const actual = await scrypt(password, salt, 64);
  return scheme === 'scrypt' && crypto.timingSafeEqual(actual, expected);
}

const normalizeEmail = email => String(email || '').trim().toLowerCase();
const sha256 = value => crypto.createHash('sha256').update(value).digest('hex');

function parseCookies(header) {
  const out = {};
  String(header || '').split(';').forEach(pair => {
    const i = pair.indexOf('=');
    if (i > 0) out[pair.slice(0, i).trim()] = decodeURIComponent(pair.slice(i + 1).trim());
  });
  return out;
}

function createAuth(client, prefix = 'vibe-poker') {
  const adminsKey = `${prefix}:admins`;
  const sessionKey = token => `${prefix}:session:${sha256(token)}`;

  async function setAdmin(email, password) {
    await client.hSet(adminsKey, normalizeEmail(email), await hashPassword(password));
  }

  function cookie(req, value, maxAge) {
    const secure = req.secure ? '; Secure' : '';
    return `${COOKIE}=${value}; HttpOnly; Path=/; Max-Age=${maxAge}; SameSite=Strict${secure}`;
  }

  async function login(req, res) {
    const attemptsKey = `${prefix}:login:${req.ip}`;
    const attempts = await client.incr(attemptsKey);
    if (attempts === 1) await client.expire(attemptsKey, LOGIN_WINDOW_S);
    if (attempts > LOGIN_MAX_ATTEMPTS) throw new HttpError(429, 'Too many attempts. Try again later.');

    const email = normalizeEmail(req.body && req.body.email);
    const password = req.body && req.body.password;
    if (!email || typeof password !== 'string') throw new HttpError(400, 'Email and password are required.');

    const stored = await client.hGet(adminsKey, email);
    if (!(await checkPassword(password, stored))) throw new HttpError(401, 'Invalid email or password.');

    await client.del(attemptsKey);
    const token = crypto.randomBytes(32).toString('hex');
    await client.set(sessionKey(token), email, { EX: SESSION_TTL_S });
    res.setHeader('Set-Cookie', cookie(req, token, SESSION_TTL_S));
    res.json({ email });
  }

  async function sessionEmail(req) {
    const token = parseCookies(req.headers.cookie)[COOKIE];
    return token ? client.get(sessionKey(token)) : null;
  }

  async function logout(req, res) {
    const token = parseCookies(req.headers.cookie)[COOKIE];
    if (token) await client.del(sessionKey(token));
    res.setHeader('Set-Cookie', cookie(req, '', 0));
    res.json({ ok: true });
  }

  async function me(req, res) {
    const email = await sessionEmail(req);
    if (!email) throw new HttpError(401, 'Not signed in.');
    res.json({ email });
  }

  async function requireAdmin(req, res, next) {
    try {
      const email = await sessionEmail(req);
      if (!email) throw new HttpError(401, 'Not signed in.');
      req.admin = email;
      next();
    } catch (err) {
      next(err);
    }
  }

  return { setAdmin, login, logout, me, requireAdmin };
}

module.exports = { createAuth };
