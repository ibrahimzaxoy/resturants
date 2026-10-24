const { db } = require('./db');
const { HttpError } = require('./errors');

const COOKIE = 'rms_session';

// A session ends after IDLE_DAYS without any request; screens in daily use stay logged in.
const IDLE_DAYS = 7;
const LAST_SEEN = "COALESCE(NULLIF(s.last_seen_at, ''), s.created_at)";
const SESSION_ALIVE = `${LAST_SEEN} > strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-${IDLE_DAYS} days')`;
// The browser cookie outlives the session (400 days is the browser maximum); the server decides when it ends.
const COOKIE_MAX_AGE = 1000 * 60 * 60 * 24 * 400;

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
    WHERE s.token = ? AND u.active = 1 AND ${SESSION_ALIVE}`).get(token) || null;
}

// Marks a session as used, writing at most once every few minutes.
function touchSession(header) {
  const token = parseCookies(header)[COOKIE];
  if (!token) return;
  db.prepare(`UPDATE sessions AS s SET last_seen_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
    WHERE token = ? AND ${LAST_SEEN} < strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-5 minutes')`).run(token);
}

function deleteExpiredSessions() {
  db.prepare(`DELETE FROM sessions AS s WHERE NOT (${SESSION_ALIVE})`).run();
}
deleteExpiredSessions();
setInterval(deleteExpiredSessions, 60 * 60 * 1000).unref();

// Attaches req.user when a valid session cookie is present.
function loadUser(req, _res, next) {
  req.user = userFromCookieHeader(req.headers.cookie);
  if (req.user) touchSession(req.headers.cookie);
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

module.exports = { COOKIE, COOKIE_MAX_AGE, SESSION_ALIVE, parseCookies, userFromCookieHeader, loadUser, requireRole };
