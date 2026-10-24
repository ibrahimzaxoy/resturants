const { db } = require('./db');
const { HttpError } = require('./errors');

const COOKIE = 'rms_session';

function parseCookies(header = '') {
  const out = {};
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

function userFromCookieHeader(header) {
  const token = parseCookies(header)[COOKIE];
  if (!token) return null;
  return db.prepare(`
    SELECT u.id, u.name, u.username, u.role, u.must_change_password AS mustChangePassword FROM sessions s
    JOIN users u ON u.id = s.user_id
    WHERE s.token = ? AND u.active = 1`).get(token) || null;
}

// Attaches req.user when a valid session cookie is present.
function loadUser(req, _res, next) {
  req.user = userFromCookieHeader(req.headers.cookie);
  next();
}

// Admins can use every staff screen; other roles only their own.
function requireRole(...roles) {
  return (req, _res, next) => {
    if (!req.user) return next(new HttpError(401, 'notLoggedIn'));
    if (req.user.mustChangePassword) return next(new HttpError(403, 'mustChangePassword'));
    if (req.user.role !== 'admin' && !roles.includes(req.user.role)) return next(new HttpError(403, 'forbidden'));
    next();
  };
}

module.exports = { COOKIE, parseCookies, userFromCookieHeader, loadUser, requireRole };
