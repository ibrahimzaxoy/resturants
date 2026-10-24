const express = require('express');
const { db, newToken } = require('../db');
const { hashPassword, verifyPassword, MIN_PASSWORD } = require('../passwords');
const { COOKIE, COOKIE_MAX_AGE, parseCookies } = require('../auth');
const { HttpError } = require('../errors');

const router = express.Router();

const HOME = { admin: '/admin', waiter: '/waiter', kitchen: '/kitchen' };

// Failed password attempts, counted per key for WINDOW_MS from the first failure.
// Once a key reaches its limit, every attempt is refused until the window ends.
const WINDOW_MS = 15 * 60 * 1000;
const MAX_PER_ACCOUNT = 5;
const MAX_PER_DEVICE = 20;
const failures = new Map();

function live(key) {
  const f = failures.get(key);
  if (f && Date.now() - f.first > WINDOW_MS) failures.delete(key);
  return failures.get(key);
}

function checkLimit(key, max) {
  const f = live(key);
  if (f && f.count >= max) {
    throw new HttpError(429, 'tooManyLogins', { minutes: Math.ceil((f.first + WINDOW_MS - Date.now()) / 60000) });
  }
}

function recordFailure(key) {
  const f = live(key);
  if (f) f.count++;
  else failures.set(key, { count: 1, first: Date.now() });
}

setInterval(() => { for (const key of failures.keys()) live(key); }, WINDOW_MS).unref();

router.post('/login', (req, res) => {
  const { username = '', password = '' } = req.body || {};
  const name = String(username).trim();
  const deviceKey = `ip:${req.ip}`;
  const accountKey = `${deviceKey}|${name.toLowerCase()}`;
  checkLimit(deviceKey, MAX_PER_DEVICE);
  checkLimit(accountKey, MAX_PER_ACCOUNT);

  const user = db.prepare('SELECT * FROM users WHERE username = ? AND active = 1').get(name);
  if (!user || !verifyPassword(String(password), user.password_hash)) {
    recordFailure(deviceKey);
    recordFailure(accountKey);
    throw new HttpError(401, 'badLogin');
  }
  failures.delete(accountKey);

  const token = newToken(32);
  db.prepare('INSERT INTO sessions (token, user_id) VALUES (?, ?)').run(token, user.id);
  res.cookie(COOKIE, token, { httpOnly: true, sameSite: 'lax', maxAge: COOKIE_MAX_AGE });
  res.json({
    user: { id: user.id, name: user.name, role: user.role, mustChangePassword: user.must_change_password },
    home: HOME[user.role],
  });
});

// Logged-in users change their own password. Their other devices are logged out.
router.post('/change-password', (req, res) => {
  if (!req.user) throw new HttpError(401, 'notLoggedIn');
  const { current = '', password = '' } = req.body || {};
  const key = `change:${req.user.id}`;
  checkLimit(key, MAX_PER_ACCOUNT);

  const { password_hash: hash } = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(req.user.id);
  if (!verifyPassword(String(current), hash)) {
    recordFailure(key);
    throw new HttpError(400, 'wrongCurrentPassword');
  }
  failures.delete(key);
  const next = String(password);
  if (next.length < MIN_PASSWORD) throw new HttpError(400, 'passwordShort', { n: MIN_PASSWORD });
  if (next === String(current)) throw new HttpError(400, 'samePassword');

  const token = parseCookies(req.headers.cookie)[COOKIE];
  db.prepare('UPDATE users SET password_hash = ?, must_change_password = 0 WHERE id = ?').run(hashPassword(next), req.user.id);
  db.prepare('DELETE FROM sessions WHERE user_id = ? AND token != ?').run(req.user.id, token);
  res.json({ ok: true, home: HOME[req.user.role] });
});

router.post('/logout', (req, res) => {
  const token = parseCookies(req.headers.cookie)[COOKIE];
  if (token) db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
  res.clearCookie(COOKIE);
  res.json({ ok: true });
});

router.get('/me', (req, res) => {
  if (!req.user) throw new HttpError(401, 'notLoggedIn');
  res.json({ user: req.user, home: HOME[req.user.role] });
});

module.exports = { router };
