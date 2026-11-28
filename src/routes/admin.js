const express = require('express');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const QRCode = require('qrcode');
const { db, newToken, getSettings, DEFAULT_SETTINGS, SECRET_SETTINGS } = require('../db');
const aiImage = require('../ai-image');
const themes = require('../themes');
const { requireRole, SESSION_ALIVE } = require('../auth');
const { hashPassword, MIN_PASSWORD } = require('../passwords');
const { HttpError } = require('../errors');
const { orderWithItems } = require('../orders');
const { notify } = require('../realtime');
const { toCents, moneyOut, ORDER_MONEY } = require('../money');
const push = require('../push');

const router = express.Router();
router.use(requireRole('admin'));

const UPLOAD_DIR = path.join(__dirname, '..', '..', 'data', 'uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

// ---------- field coercion ----------
const coerce = {
  string: (v) => String(v ?? '').trim(),
  number: (v) => { const n = parseFloat(v); return Number.isFinite(n) ? n : 0; },
  int: (v) => { const n = parseInt(v, 10); return Number.isFinite(n) ? n : 0; },
  bool: (v) => (v === true || v === 1 || v === '1' || v === 'true' || v === 'on' ? 1 : 0),
};

function pick(body, fields, existing) {
  const out = {};
  for (const [name, spec] of Object.entries(fields)) {
    if (body[name] === undefined) {
      if (!existing && spec.default !== undefined) out[name] = spec.default;
      continue;
    }
    out[name] = coerce[spec.type](body[name]);
    if (spec.oneOf && !spec.oneOf.includes(out[name])) throw new HttpError(400, 'invalidField', { field: spec.label || name });
    if (spec.min !== undefined && out[name] < spec.min) throw new HttpError(400, 'minValue', { field: spec.label || name, min: spec.min });
  }
  for (const [name, spec] of Object.entries(fields)) {
    const value = out[name] ?? (existing && existing[name]);
    if (spec.required && (value === undefined || value === '')) throw new HttpError(400, 'required', { field: spec.label || name });
  }
  return out;
}

function sqlError(err) {
  if (/UNIQUE/i.test(err.message)) return new HttpError(409, 'nameUsed');
  if (/FOREIGN KEY/i.test(err.message)) return new HttpError(409, 'inUse');
  return err;
}

// Registers list/create/update/delete routes for a simple table.
// `out` adjusts each row before it is sent (e.g. cents to amounts).
function crud(route, { table, fields, listSql, beforeSave, beforeDelete, hide = [], out = (row) => row, onChange }) {
  const clean = (row) => { if (row) hide.forEach((k) => delete row[k]); return row && out(row); };
  const getOne = (id) => db.prepare(`SELECT * FROM ${table} WHERE id = ?`).get(Number(id));

  router.get(route, (_req, res) => res.json(db.prepare(listSql).all().map(clean)));

  router.post(route, (req, res) => {
    const data = pick(req.body, fields, null);
    if (beforeSave) Object.assign(data, beforeSave(data, null, req.body));
    const cols = Object.keys(data);
    try {
      const { lastInsertRowid } = db.prepare(`INSERT INTO ${table} (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`).run(...cols.map((c) => data[c]));
      onChange && onChange();
      res.json(clean(getOne(lastInsertRowid)));
    } catch (err) { throw sqlError(err); }
  });

  router.put(`${route}/:id`, (req, res) => {
    const existing = getOne(req.params.id);
    if (!existing) throw new HttpError(404, 'notFound');
    const data = pick(req.body, fields, existing);
    if (beforeSave) Object.assign(data, beforeSave(data, existing, req.body, req));
    const cols = Object.keys(data);
    if (cols.length) {
      try {
        db.prepare(`UPDATE ${table} SET ${cols.map((c) => `${c} = ?`).join(', ')} WHERE id = ?`).run(...cols.map((c) => data[c]), existing.id);
      } catch (err) { throw sqlError(err); }
    }
    onChange && onChange();
    res.json(clean(getOne(existing.id)));
  });

  router.delete(`${route}/:id`, (req, res) => {
    const existing = getOne(req.params.id);
    if (!existing) throw new HttpError(404, 'notFound');
    if (beforeDelete) beforeDelete(existing, req);
    try {
      db.prepare(`DELETE FROM ${table} WHERE id = ?`).run(existing.id);
    } catch (err) { throw sqlError(err); }
    onChange && onChange();
    res.json({ ok: true });
  });
}

// ---------- categories ----------
crud('/categories', {
  table: 'categories',
  fields: {
    name: { type: 'string', required: true, label: 'f_name' },
    name_ar: { type: 'string', default: '' },
    description: { type: 'string', default: '' },
    description_ar: { type: 'string', default: '' },
    image: { type: 'string', default: '' },
    station: { type: 'string', default: 'kitchen', oneOf: ['kitchen', 'bar'], label: 'f_station' },
    sort_order: { type: 'int', default: 0 },
    active: { type: 'bool', default: 1 },
  },
  listSql: `SELECT c.*, (SELECT COUNT(*) FROM products p WHERE p.category_id = c.id) AS product_count
            FROM categories c ORDER BY c.sort_order, c.name`,
  beforeDelete: (cat) => {
    const n = db.prepare('SELECT COUNT(*) AS n FROM products WHERE category_id = ?').get(cat.id).n;
    if (n) throw new HttpError(409, 'categoryHasProducts', { name: cat.name, name_ar: cat.name_ar, n });
  },
  onChange: notify.menu,
});

// ---------- products ----------
crud('/products', {
  table: 'products',
  fields: {
    category_id: { type: 'int', required: true, label: 'f_category' },
    name: { type: 'string', required: true, label: 'f_name' },
    name_ar: { type: 'string', default: '' },
    description: { type: 'string', default: '' },
    description_ar: { type: 'string', default: '' },
    price: { type: 'number', required: true, min: 0, label: 'f_price' },
    image: { type: 'string', default: '' },
    available: { type: 'bool', default: 1 },
    active: { type: 'bool', default: 1 },
    sort_order: { type: 'int', default: 0 },
  },
  listSql: `SELECT p.*, c.name AS category_name, c.name_ar AS category_name_ar FROM products p JOIN categories c ON c.id = p.category_id
            ORDER BY c.sort_order, p.sort_order, p.name`,
  beforeSave: (data) => {
    if (data.category_id !== undefined && !db.prepare('SELECT id FROM categories WHERE id = ?').get(data.category_id)) {
      throw new HttpError(400, 'chooseCategory');
    }
    return data.price !== undefined ? { price: toCents(data.price) } : {};
  },
  out: (row) => moneyOut(row, ['price']),
  onChange: notify.menu,
});

// ---------- tables ----------
crud('/tables', {
  table: 'tables',
  fields: {
    name: { type: 'string', required: true, label: 'f_name' },
    area: { type: 'string', default: 'Main hall' },
    seats: { type: 'int', default: 4, min: 1, label: 'f_seats' },
    sort_order: { type: 'int', default: 0 },
  },
  listSql: 'SELECT * FROM tables ORDER BY sort_order, name',
  beforeSave: (_data, existing) => (existing ? {} : { token: newToken() }),
  beforeDelete: (t) => {
    if (t.status === 'occupied') throw new HttpError(409, 'hasGuests', { table: t.name });
  },
  onChange: notify.tables,
});

router.post('/tables/:id/regenerate-token', (req, res) => {
  const r = db.prepare('UPDATE tables SET token = ? WHERE id = ?').run(newToken(), Number(req.params.id));
  if (!r.changes) throw new HttpError(404, 'notFound');
  res.json({ ok: true });
});

// ---------- users ----------
crud('/users', {
  table: 'users',
  fields: {
    name: { type: 'string', required: true, label: 'f_name' },
    username: { type: 'string', required: true, label: 'f_username' },
    role: { type: 'string', required: true, oneOf: ['admin', 'waiter', 'kitchen'], label: 'f_role' },
    active: { type: 'bool', default: 1 },
  },
  listSql: `SELECT u.*, (SELECT COUNT(*) FROM sessions s WHERE s.user_id = u.id AND ${SESSION_ALIVE}) AS devices
    FROM users u ORDER BY role, name`,
  hide: ['password_hash'],
  beforeSave: (data, existing, body, req) => {
    const password = String(body.password || '');
    if (!existing && password.length < MIN_PASSWORD) throw new HttpError(400, 'passwordShort', { n: MIN_PASSWORD });
    if (existing && password && password.length < MIN_PASSWORD) throw new HttpError(400, 'passwordShort', { n: MIN_PASSWORD });
    if (existing && req && existing.id === req.user.id && (data.active === 0 || (data.role && data.role !== 'admin'))) {
      throw new HttpError(400, 'selfDemote');
    }
    // A password the admin sets for someone else is temporary: that person picks their own at next login.
    const self = existing && req && existing.id === req.user.id;
    const extra = password ? { password_hash: hashPassword(password), must_change_password: self ? 0 : 1 } : {};
    if (existing && (data.active === 0 || password)) db.prepare('DELETE FROM sessions WHERE user_id = ?').run(existing.id);
    return extra;
  },
  beforeDelete: (user, req) => {
    if (user.id === req.user.id) throw new HttpError(400, 'selfDelete');
    if (user.role === 'admin' && db.prepare("SELECT COUNT(*) AS n FROM users WHERE role = 'admin' AND active = 1").get().n <= 1) {
      throw new HttpError(400, 'lastAdmin');
    }
  },
});

// Ends every session of a user, e.g. for a lost phone. Includes the admin's own when it is their account.
router.post('/users/:id/logout-all', (req, res) => {
  const user = db.prepare('SELECT id FROM users WHERE id = ?').get(Number(req.params.id));
  if (!user) throw new HttpError(404, 'notFound');
  const { changes } = db.prepare('DELETE FROM sessions WHERE user_id = ?').run(user.id);
  res.json({ ok: true, devices: changes, self: user.id === req.user.id });
});

// ---------- notifications ----------
crud('/push-messages', {
  table: 'push_messages',
  fields: {
    title: { type: 'string', default: '' },
    title_ar: { type: 'string', default: '' },
    body: { type: 'string', default: '' },
    body_ar: { type: 'string', default: '' },
    send_time: { type: 'string', required: true, label: 'f_sendTime' },
    active: { type: 'bool', default: 1 },
  },
  listSql: 'SELECT * FROM push_messages ORDER BY send_time, id',
  beforeSave: (data, existing) => {
    if (data.send_time !== undefined && !/^([01]\d|2[0-3]):[0-5]\d$/.test(data.send_time)) {
      throw new HttpError(400, 'invalidField', { field: 'f_sendTime' });
    }
    const merged = { ...existing, ...data };
    if (!merged.title && !merged.title_ar) throw new HttpError(400, 'required', { field: 'f_pushTitle' });
    if (!merged.body && !merged.body_ar) throw new HttpError(400, 'required', { field: 'f_pushBody' });
    // A new time means it may go out again today.
    return data.send_time !== undefined && existing && data.send_time !== existing.send_time ? { last_sent_on: '' } : {};
  },
});

router.get('/push/stats', (_req, res) => res.json({ subscribers: push.subscriberCount() }));

router.post('/push-messages/:id/send', async (req, res) => {
  const msg = db.prepare('SELECT * FROM push_messages WHERE id = ?').get(Number(req.params.id));
  if (!msg) throw new HttpError(404, 'notFound');
  res.json(await push.sendMessage(msg));
});

// ---------- themes ----------
const HEX = /^#[0-9a-f]{6}$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

crud('/themes', {
  table: 'themes',
  fields: {
    name: { type: 'string', required: true, label: 'f_name' },
    name_ar: { type: 'string', default: '' },
    mode: { type: 'string', default: 'light', oneOf: ['light', 'dark'], label: 'f_mode' },
    primary_color: { type: 'string', default: '#e85d2a' },
    accent_color: { type: 'string', default: '#1f9d55' },
    bg_color: { type: 'string', default: '#f6f5f3' },
    surface_color: { type: 'string', default: '#ffffff' },
    decoration: { type: 'string', default: 'none', oneOf: themes.DECORATIONS, label: 'f_decoration' },
    decoration_emojis: { type: 'string', default: '' },
    banner_text: { type: 'string', default: '' },
    banner_text_ar: { type: 'string', default: '' },
    hero_image: { type: 'string', default: '' },
    start_date: { type: 'string', default: '' },
    end_date: { type: 'string', default: '' },
    repeat_yearly: { type: 'bool', default: 1 },
    sort_order: { type: 'int', default: 0 },
  },
  listSql: 'SELECT * FROM themes ORDER BY sort_order, id',
  beforeSave: (data, existing) => {
    const v = { ...existing, ...data };
    for (const k of ['primary_color', 'accent_color', 'bg_color', 'surface_color']) {
      if (!HEX.test(v[k] || '')) throw new HttpError(400, 'badColor');
    }
    for (const k of ['start_date', 'end_date']) {
      if (v[k] && !DATE.test(v[k])) throw new HttpError(400, 'badDate');
    }
    if (Boolean(v.start_date) !== Boolean(v.end_date)) throw new HttpError(400, 'bothDates');
    if (data.decoration_emojis !== undefined) return { decoration_emojis: data.decoration_emojis.slice(0, 60) };
    return {};
  },
  beforeDelete: (theme) => {
    const { base, themes: all } = themes.state();
    if (all.length <= 1) throw new HttpError(400, 'lastTheme');
    if (base && base.id === theme.id) throw new HttpError(409, 'themeInUse');
  },
  onChange: notify.settings,
});

router.get('/theme-state', (_req, res) => {
  const { active, base, scheduled, auto } = themes.state();
  res.json({ activeId: active?.id ?? null, baseId: base?.id ?? null, scheduledId: scheduled?.id ?? null, auto, today: themes.localDate() });
});

router.post('/themes/:id/activate', (req, res) => {
  const theme = db.prepare('SELECT id FROM themes WHERE id = ?').get(Number(req.params.id));
  if (!theme) throw new HttpError(404, 'notFound');
  db.prepare("INSERT INTO settings (key, value) VALUES ('active_theme_id', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(String(theme.id));
  notify.settings();
  res.json({ ok: true });
});

router.put('/theme-auto', (req, res) => {
  db.prepare("INSERT INTO settings (key, value) VALUES ('theme_auto', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(req.body.auto ? '1' : '0');
  notify.settings();
  res.json({ ok: true });
});

// ---------- settings / theme ----------
// Secrets are never sent back; the admin only sees whether one is saved.
function adminSettings() {
  const s = getSettings();
  for (const key of SECRET_SETTINGS) {
    s[`${key}_set`] = Boolean(s[key]);
    s[key] = '';
  }
  return { ...s, ai: aiImage.status() };
}

router.get('/settings', (_req, res) => res.json(adminSettings()));

router.put('/settings', (req, res) => {
  const upsert = db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value');
  for (const key of Object.keys(DEFAULT_SETTINGS)) {
    if (req.body[key] === undefined) continue;
    const value = String(req.body[key]).trim();
    // An empty secret field means "keep the saved one"; clearing it is a separate flag.
    if (SECRET_SETTINGS.includes(key) && !value) continue;
    upsert.run(key, value);
  }
  for (const key of SECRET_SETTINGS) {
    if (req.body[`${key}_clear`]) upsert.run(key, '');
  }
  notify.settings();
  res.json(adminSettings());
});

// ---------- AI photo enhancement ----------
router.get('/ai/status', (_req, res) => res.json(aiImage.status()));

router.post('/ai/enhance-image', async (req, res) => {
  const { imageUrl, name, description } = req.body || {};
  res.json(await aiImage.enhance({
    imageUrl,
    name: String(name || '').slice(0, 120),
    description: String(description || '').slice(0, 300),
    uploadDir: UPLOAD_DIR,
  }));
});

// ---------- image upload (sent as a data URL to avoid multipart parsing) ----------
const MIME_EXT = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif', 'image/svg+xml': 'svg' };
router.post('/upload', (req, res) => {
  const m = /^data:([\w/+.-]+);base64,(.+)$/.exec(String(req.body.dataUrl || ''));
  if (!m || !MIME_EXT[m[1]]) throw new HttpError(400, 'badImage');
  const buf = Buffer.from(m[2], 'base64');
  if (buf.length > 4 * 1024 * 1024) throw new HttpError(400, 'imageTooLarge');
  const file = `${crypto.randomBytes(8).toString('hex')}.${MIME_EXT[m[1]]}`;
  fs.writeFileSync(path.join(UPLOAD_DIR, file), buf);
  res.json({ url: `/uploads/${file}` });
});

// ---------- QR codes ----------
function lanAddresses() {
  return Object.values(os.networkInterfaces()).flat()
    .filter((a) => a && a.family === 'IPv4' && !a.internal).map((a) => a.address);
}

function baseUrl(req) {
  const configured = getSettings().public_base_url.replace(/\/+$/, '');
  if (configured) return configured;
  const host = req.get('host') || '';
  const port = host.includes(':') ? host.split(':').pop() : '';
  // A QR code pointing at "localhost" would be useless on a customer's phone.
  if (/^(localhost|127\.|\[::1\])/.test(host)) {
    const ip = lanAddresses()[0];
    if (ip) return `${req.protocol}://${ip}${port ? `:${port}` : ''}`;
  }
  return `${req.protocol}://${host}`;
}

router.get('/server-info', (req, res) => {
  res.json({ baseUrl: baseUrl(req), lanAddresses: lanAddresses() });
});

router.get('/tables/:id/qr.svg', async (req, res) => {
  const table = db.prepare('SELECT * FROM tables WHERE id = ?').get(Number(req.params.id));
  if (!table) throw new HttpError(404, 'notFound');
  const svg = await QRCode.toString(`${baseUrl(req)}/m/${table.token}`, { type: 'svg', margin: 1, errorCorrectionLevel: 'M' });
  res.type('image/svg+xml').send(svg);
});

router.get('/tables-with-urls', (req, res) => {
  const base = baseUrl(req);
  res.json(db.prepare('SELECT * FROM tables ORDER BY sort_order, name').all().map((t) => ({ ...t, url: `${base}/m/${t.token}` })));
});

// ---------- orders & reports ----------
function range(req) {
  const from = req.query.from ? new Date(req.query.from) : new Date(Date.now() - 86400000);
  const to = req.query.to ? new Date(req.query.to) : new Date();
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) throw new HttpError(400, 'invalidRange');
  return [from.toISOString(), to.toISOString()];
}

router.get('/orders', (req, res) => {
  const [from, to] = range(req);
  const status = ['open', 'paid', 'cancelled'].includes(req.query.status) ? req.query.status : null;
  res.json(db.prepare(`
    SELECT o.*, (SELECT COALESCE(SUM(qty),0) FROM order_items i WHERE i.order_id = o.id AND i.status != 'cancelled') AS item_count
    FROM orders o
    WHERE (o.status = 'open' OR (o.closed_at >= ? AND o.closed_at < ?)) ${status ? 'AND o.status = ?' : ''}
    ORDER BY o.id DESC LIMIT 500`).all(from, to, ...(status ? [status] : [])).map((o) => moneyOut(o, ORDER_MONEY)));
});

router.get('/orders/:id', (req, res) => {
  const order = orderWithItems(Number(req.params.id));
  if (!order) throw new HttpError(404, 'notFound');
  res.json(order);
});

router.get('/reports', (req, res) => {
  const [from, to] = range(req);
  const paid = "o.status = 'paid' AND o.closed_at >= ? AND o.closed_at < ?";
  const summary = db.prepare(`
    SELECT COUNT(*) AS orders, COALESCE(SUM(total),0) AS revenue, COALESCE(SUM(tax),0) AS tax,
           COALESCE(SUM(discount),0) AS discounts, COALESCE(SUM(guests),0) AS guests
    FROM orders o WHERE ${paid}`).get(from, to);
  const byPayment = db.prepare(`SELECT payment_method AS method, COUNT(*) AS orders, SUM(total) AS revenue FROM orders o WHERE ${paid} GROUP BY payment_method`).all(from, to);
  const topProducts = db.prepare(`
    SELECT i.name, MAX(i.name_ar) AS name_ar, SUM(i.qty) AS qty, SUM(i.qty * i.price) AS revenue
    FROM order_items i JOIN orders o ON o.id = i.order_id
    WHERE ${paid} AND i.status != 'cancelled' GROUP BY i.name ORDER BY qty DESC LIMIT 10`).all(from, to);
  const byWaiter = db.prepare(`SELECT waiter_name AS name, COUNT(*) AS orders, SUM(total) AS revenue FROM orders o WHERE ${paid} GROUP BY waiter_name ORDER BY revenue DESC`).all(from, to);
  const closedTimes = db.prepare(`SELECT closed_at, total FROM orders o WHERE ${paid}`).all(from, to);
  const cancelledItems = db.prepare(`
    SELECT COUNT(*) AS n, COALESCE(SUM(i.qty * i.price),0) AS value FROM order_items i JOIN orders o ON o.id = i.order_id
    WHERE i.status = 'cancelled' AND i.updated_at >= ? AND i.updated_at < ?`).get(from, to);
  const live = db.prepare(`
    SELECT (SELECT COUNT(*) FROM tables WHERE status = 'occupied') AS occupied,
           (SELECT COUNT(*) FROM tables WHERE status = 'cleaning') AS cleaning,
           (SELECT COUNT(*) FROM tables) AS tables,
           (SELECT COALESCE(SUM(total),0) FROM orders WHERE status = 'open') AS open_value,
           (SELECT COUNT(*) FROM order_items i JOIN orders o ON o.id = i.order_id WHERE o.status = 'open' AND i.status IN ('pending','preparing')) AS in_kitchen`).get();
  const amounts = (rows, fields) => rows.map((r) => moneyOut(r, fields));
  res.json({
    summary: moneyOut(summary, ['revenue', 'tax', 'discounts']),
    byPayment: amounts(byPayment, ['revenue']),
    topProducts: amounts(topProducts, ['revenue']),
    byWaiter: amounts(byWaiter, ['revenue']),
    closedTimes: amounts(closedTimes, ['total']),
    cancelledItems: moneyOut(cancelledItems, ['value']),
    live: moneyOut(live, ['open_value']),
  });
});

module.exports = { router };
