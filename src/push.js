// Web push: customers who allow notifications on the QR menu get the admin's scheduled messages,
// even when their browser is closed. Browsers only allow this on https:// pages (or localhost).
const webpush = require('web-push');
const { db, getSettings } = require('./db');

const CHECK_MS = 60 * 1000;
// A message whose time passed while the server was off is still sent if it is at most this late.
const LATE_LIMIT_MIN = 60;
// The server will only send to real browser push services, never to arbitrary addresses.
const PUSH_HOSTS = ['googleapis.com', 'mozilla.com', 'push.apple.com', 'notify.windows.com'];

// The key pair is made once and kept; changing it would break every existing subscription.
function keys() {
  let row = db.prepare('SELECT public_key, private_key FROM push_keys WHERE id = 1').get();
  if (!row) {
    const k = webpush.generateVAPIDKeys();
    db.prepare('INSERT INTO push_keys (id, public_key, private_key) VALUES (1, ?, ?)').run(k.publicKey, k.privateKey);
    row = { public_key: k.publicKey, private_key: k.privateKey };
  }
  return row;
}

const publicKey = () => keys().public_key;

function isPushEndpoint(endpoint) {
  try {
    const url = new URL(endpoint);
    return url.protocol === 'https:' && PUSH_HOSTS.some((h) => url.hostname === h || url.hostname.endsWith(`.${h}`));
  } catch {
    return false;
  }
}

function subscribe({ endpoint, keys: k } = {}, lang) {
  if (typeof endpoint !== 'string' || endpoint.length > 1000 || !isPushEndpoint(endpoint)) return false;
  if (!k || typeof k.p256dh !== 'string' || typeof k.auth !== 'string' || k.p256dh.length > 200 || k.auth.length > 100) return false;
  db.prepare(`INSERT INTO push_subscriptions (endpoint, p256dh, auth, lang) VALUES (?, ?, ?, ?)
    ON CONFLICT(endpoint) DO UPDATE SET p256dh = excluded.p256dh, auth = excluded.auth, lang = excluded.lang`)
    .run(endpoint, k.p256dh, k.auth, lang === 'ar' ? 'ar' : 'en');
  return true;
}

function unsubscribe(endpoint) {
  db.prepare('DELETE FROM push_subscriptions WHERE endpoint = ?').run(String(endpoint || ''));
}

const subscriberCount = () => db.prepare('SELECT COUNT(*) AS n FROM push_subscriptions').get().n;

// Sends one message to every subscriber, each in their own language. Dead subscriptions are removed.
async function sendMessage(msg) {
  const k = keys();
  const s = getSettings();
  const base = (s.public_base_url || '').replace(/\/+$/, '');
  const vapidDetails = {
    subject: base.startsWith('https://') ? base : 'mailto:notifications@restaurant.invalid',
    publicKey: k.public_key,
    privateKey: k.private_key,
  };
  const pick = (field, lang) => (lang === 'ar' && msg[`${field}_ar`]) || msg[field] || msg[`${field}_ar`] || '';
  const subs = db.prepare('SELECT * FROM push_subscriptions').all();
  const result = { sent: 0, failed: 0, removed: 0 };
  await Promise.all(subs.map(async (sub) => {
    const payload = JSON.stringify({
      title: pick('title', sub.lang) || (sub.lang === 'ar' && s.restaurant_name_ar) || s.restaurant_name,
      body: pick('body', sub.lang),
      icon: s.logo || undefined,
      url: '/menu',
    });
    try {
      await webpush.sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, payload, { TTL: 4 * 60 * 60, vapidDetails });
      result.sent++;
    } catch (err) {
      // 404/410: the customer turned notifications off or the browser dropped the subscription.
      if (err.statusCode === 404 || err.statusCode === 410) {
        unsubscribe(sub.endpoint);
        result.removed++;
      } else {
        result.failed++;
        console.warn(`Push to ${new URL(sub.endpoint).hostname} failed: ${err.statusCode || ''} ${err.message}`);
      }
    }
  }));
  return result;
}

const pad = (n) => String(n).padStart(2, '0');
const localDate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

// Sends each active message once a day at its time (server's local clock).
async function sendDue(now = new Date()) {
  const today = localDate(now);
  const minutes = now.getHours() * 60 + now.getMinutes();
  const due = db.prepare("SELECT * FROM push_messages WHERE active = 1 AND last_sent_on != ?").all(today).filter((m) => {
    const [h, min] = m.send_time.split(':').map(Number);
    const at = h * 60 + min;
    return minutes >= at && minutes < at + LATE_LIMIT_MIN;
  });
  for (const msg of due) {
    // Marked first so a slow send can never run twice.
    db.prepare('UPDATE push_messages SET last_sent_on = ? WHERE id = ?').run(today, msg.id);
    const r = await sendMessage(msg);
    console.log(`Notification "${msg.title || msg.title_ar}" sent to ${r.sent} customer(s)${r.failed ? `, ${r.failed} failed` : ''}`);
  }
}

function schedule() {
  const run = () => sendDue().catch((err) => console.error('Scheduled notifications failed:', err));
  run();
  setInterval(run, CHECK_MS).unref();
}

module.exports = { publicKey, subscribe, unsubscribe, subscriberCount, sendMessage, sendDue, schedule, localDate };
