const express = require('express');
const { db, newToken } = require('../db');
const { verifyPassword } = require('../passwords');
const { COOKIE, parseCookies } = require('../auth');
const { HttpError } = require('../errors');

const router = express.Router();

const HOME = { admin: '/admin', waiter: '/waiter', kitchen: '/kitchen' };

router.post('/login', (req, res) => {
  const { username = '', password = '' } = req.body || {};
  const user = db.prepare('SELECT * FROM users WHERE username = ? AND active = 1').get(String(username).trim());
  if (!user || !verifyPassword(String(password), user.password_hash)) throw new HttpError(401, 'badLogin');
  const token = newToken(32);
  db.prepare('INSERT INTO sessions (token, user_id) VALUES (?, ?)').run(token, user.id);
  res.cookie(COOKIE, token, { httpOnly: true, sameSite: 'lax', maxAge: 1000 * 60 * 60 * 24 * 30 });
  res.json({ user: { id: user.id, name: user.name, role: user.role }, home: HOME[user.role] });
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
