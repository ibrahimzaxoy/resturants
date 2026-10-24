const express = require('express');
const { db, tx } = require('../db');
const { requireRole } = require('../auth');
const { HttpError } = require('../errors');
const { notify } = require('../realtime');

const router = express.Router();
router.use(requireRole('kitchen'));

// Everything the kitchen still has to deal with: new, cooking and ready-but-not-served items.
router.get('/items', (req, res) => {
  const station = ['kitchen', 'bar'].includes(req.query.station) ? req.query.station : null;
  const items = db.prepare(`
    SELECT i.id, i.order_id, i.name, i.name_ar, i.qty, i.note, i.station, i.batch, i.status, i.created_at, i.updated_at,
           o.table_name, o.waiter_name, o.table_id
    FROM order_items i JOIN orders o ON o.id = i.order_id
    WHERE o.status = 'open' AND i.status IN ('pending','preparing','ready')
      ${station ? 'AND i.station = ?' : ''}
    ORDER BY i.created_at, i.id`).all(...(station ? [station] : []));
  res.json(items);
});

const NEXT_ALLOWED = {
  pending: ['preparing', 'ready'],
  preparing: ['ready', 'pending'],
  ready: ['preparing'],
};

router.post('/items/status', (req, res) => {
  const ids = (Array.isArray(req.body.ids) ? req.body.ids : []).map(Number).filter(Boolean);
  const { status } = req.body;
  if (!ids.length) throw new HttpError(400, 'noItemsSelected');
  if (!['pending', 'preparing', 'ready'].includes(status)) throw new HttpError(400, 'unsupportedStatus');

  const get = db.prepare(`
    SELECT i.*, o.table_id, o.table_name FROM order_items i JOIN orders o ON o.id = i.order_id
    WHERE i.id = ? AND o.status = 'open'`);
  const update = db.prepare("UPDATE order_items SET status = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?");
  const changed = tx(() => ids.map((id) => get.get(id))
    .filter((it) => it && (NEXT_ALLOWED[it.status] || []).includes(status))
    .map((it) => { update.run(status, it.id); return it; }));

  const tableIds = new Set(changed.map((it) => it.table_id));
  tableIds.forEach((id) => notify.table(id));
  notify.tables();
  notify.kitchen();
  if (status === 'ready' && changed.length) {
    for (const tableId of tableIds) {
      const items = changed.filter((it) => it.table_id === tableId);
      notify.ready({ tableId, tableName: items[0].table_name, items: items.map((it) => ({ qty: it.qty, name: it.name, name_ar: it.name_ar })) });
    }
  }
  res.json({ updated: changed.length });
});

// Quick "out of stock" switch for the kitchen.
router.get('/products', (_req, res) => {
  res.json(db.prepare(`
    SELECT p.id, p.name, p.name_ar, p.available, c.name AS category, c.name_ar AS category_ar FROM products p
    JOIN categories c ON c.id = p.category_id WHERE p.active = 1 ORDER BY c.sort_order, p.sort_order, p.name`).all());
});

router.patch('/products/:id', (req, res) => {
  const r = db.prepare('UPDATE products SET available = ? WHERE id = ?').run(req.body.available ? 1 : 0, Number(req.params.id));
  if (!r.changes) throw new HttpError(404, 'productNotFound');
  notify.menu();
  res.json({ ok: true });
});

module.exports = { router };
