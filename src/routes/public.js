// Endpoints the customer's phone uses after scanning a table QR code. No login.
const express = require('express');
const { db, getSettings } = require('../db');
const { openOrderForTable, orderItems } = require('../orders');
const { moneyOut, ORDER_MONEY } = require('../money');
const { notify } = require('../realtime');
const { HttpError } = require('../errors');
const { activeTheme } = require('../themes');
const push = require('../push');

const router = express.Router();

function publicSettings() {
  const s = getSettings();
  ['public_base_url', 'gemini_api_key', 'ai_image_model', 'ai_auto_enhance', 'ai_style_prompt', 'active_theme_id', 'theme_auto'].forEach((k) => delete s[k]);
  s.theme = activeTheme();
  return s;
}

function menu({ includeUnavailable = false } = {}) {
  const categories = db.prepare('SELECT id, name, name_ar, description, description_ar, image, station FROM categories WHERE active = 1 ORDER BY sort_order, name').all();
  const products = db.prepare(`
    SELECT p.id, p.category_id, p.name, p.name_ar, p.description, p.description_ar, p.price, p.image, p.available
    FROM products p JOIN categories c ON c.id = p.category_id
    WHERE p.active = 1 AND c.active = 1 ${includeUnavailable ? '' : 'AND p.available = 1'}
    ORDER BY p.sort_order, p.name`).all().map((p) => moneyOut(p, ['price']));
  return { categories, products };
}

router.get('/settings', (_req, res) => res.json(publicSettings()));

router.get('/menu', (_req, res) => res.json(menu()));

function tableByToken(req) {
  const table = db.prepare('SELECT id, name, area, status FROM tables WHERE token = ?').get(req.params.token);
  if (!table) throw new HttpError(404, 'badQr');
  return table;
}

router.get('/table/:token', (req, res) => {
  const table = tableByToken(req);
  const order = table.status === 'occupied' ? openOrderForTable(table.id) : null;
  const items = order
    ? orderItems(order.id).filter((i) => i.status !== 'cancelled').map(({ id, name, name_ar, qty, price, note, status }) => ({ id, name, name_ar, qty, price, note, status }))
    : [];
  const openCalls = db.prepare('SELECT kind FROM calls WHERE table_id = ? AND resolved_at IS NULL').all(table.id).map((c) => c.kind);
  res.json({
    table: { name: table.name, area: table.area, status: table.status },
    order: order ? { ...moneyOut({ subtotal: order.subtotal, discount: order.discount, tax: order.tax, total: order.total }, ORDER_MONEY), items } : null,
    openCalls,
  });
});

router.post('/table/:token/call', (req, res) => {
  const table = tableByToken(req);
  const kind = req.body && req.body.kind === 'bill' ? 'bill' : 'waiter';
  // Do not stack duplicates if the customer taps repeatedly.
  const existing = db.prepare('SELECT id FROM calls WHERE table_id = ? AND kind = ? AND resolved_at IS NULL').get(table.id, kind);
  if (!existing) {
    db.prepare('INSERT INTO calls (table_id, kind) VALUES (?, ?)').run(table.id, kind);
    notify.call({ tableId: table.id, tableName: table.name, kind });
    notify.tables();
  }
  res.json({ ok: true });
});

// Notifications: the menu asks the customer, then registers their browser here.
router.get('/push/key', (_req, res) => res.json({ publicKey: push.publicKey() }));

router.post('/push/subscribe', (req, res) => {
  if (!push.subscribe(req.body && req.body.subscription, req.body && req.body.lang)) throw new HttpError(400, 'badSubscription');
  res.json({ ok: true });
});

router.post('/push/unsubscribe', (req, res) => {
  push.unsubscribe(req.body && req.body.endpoint);
  res.json({ ok: true });
});

module.exports = { router, menu };
