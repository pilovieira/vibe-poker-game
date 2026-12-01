const path = require('path');
const express = require('express');
const { HttpError } = require('./store');

const PUBLIC_DIR = path.join(__dirname, '..', 'public');

// Wraps async handlers so rejections reach the error middleware.
const wrap = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

function createApp({ store, auth, trustProxy = false }) {
  const app = express();
  app.disable('x-powered-by');
  if (trustProxy) app.set('trust proxy', 1);

  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'same-origin');
    next();
  });

  app.get('/healthz', (req, res) => res.json({ ok: true }));

  const api = express.Router();
  api.use(express.json({ limit: '1mb' }));
  api.use((req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  // State-changing requests must come from this very site (on top of the SameSite=Strict cookie).
  api.use((req, res, next) => {
    const origin = req.headers.origin;
    if (req.method !== 'GET' && origin && new URL(origin).host !== req.headers.host) {
      return next(new HttpError(403, 'Cross-site request blocked.'));
    }
    next();
  });

  // ---- public reads
  api.get('/players', wrap(async (req, res) => res.json(await store.listPlayers())));
  api.get('/games', wrap(async (req, res) => res.json(await store.listGames())));
  api.get('/hof', wrap(async (req, res) => res.json(await store.listHof())));

  // ---- auth
  api.post('/login', wrap(auth.login));
  api.post('/logout', wrap(auth.logout));
  api.get('/me', wrap(auth.me));

  // ---- admin writes
  api.post('/players', auth.requireAdmin, wrap(async (req, res) => res.json({ id: await store.savePlayer(req.body || {}) })));
  api.post('/games', auth.requireAdmin, wrap(async (req, res) => res.json({ id: await store.saveGame(req.body || {}) })));
  api.delete('/games/:id', auth.requireAdmin, wrap(async (req, res) => {
    await store.deleteGame(req.params.id);
    res.json({ ok: true });
  }));
  api.post('/hof', auth.requireAdmin, wrap(async (req, res) => res.json({ id: await store.addHof(req.body || {}) })));
  api.delete('/hof/:id', auth.requireAdmin, wrap(async (req, res) => {
    await store.deleteHof(req.params.id);
    res.json({ ok: true });
  }));

  api.use((req, res, next) => next(new HttpError(404, 'Not found.')));
  app.use('/api', api);

  app.get(['/login', '/login.html'], (req, res) => res.redirect(301, '/admin'));
  app.use(express.static(PUBLIC_DIR, {
    extensions: ['html'], // /admin -> admin.html
    setHeaders: (res, file) => {
      if (/\.(html|js|css)$/.test(file)) res.setHeader('Cache-Control', 'no-cache');
    }
  }));

  app.use((err, req, res, next) => {
    if (res.headersSent) return next(err);
    if (err.type === 'entity.parse.failed') err = new HttpError(400, 'Invalid JSON.');
    if (err.type === 'entity.too.large') err = new HttpError(413, 'Payload too large.');
    const status = err.status || 500;
    if (status >= 500) console.error(err);
    res.status(status).json({ error: status >= 500 ? 'Internal error.' : err.message });
  });

  return app;
}

module.exports = { createApp };
