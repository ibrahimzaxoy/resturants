const express = require('express');
const { db, tx } = require('../db');
const { requireRole } = require('../auth');
const { openOrderForTable, recalcOrder, orderWithItems } = require('../orders');
const { notify } = require('../realtime');
const { toCents, moneyOut } = require('../money');
const { HttpError } = require('../errors');
const { menu } = require('./public');

const router = express.Router();
router.use(requireRole('waiter'));

function getTable(id) {
  const table = db.prepare('SELECT id, name, area, seats, status FROM tables WHERE id = ?').get(Number(id));
  if (!table) throw new HttpError(404, 'tableNotFound');
  return table;
}

function requireOpenOrder(table) {
  const order = openOrderForTable(table.id);
  if (!order) throw new HttpError(409, 'noOpenOrder', { table: table.name });
  return order;
}

function changedTable(tableId, { kitchen = false } = {}) {
  notify.tables();
  notify.table(tableId);
  if (kitchen) notify.kitchen();
}

router.get('/menu', (_req, res) => res.json(menu({ includeUnavailable: true })));

router.get('/tables', (_req, res) => {
  const tables = db.prepare(`
    SELECT t.id, t.name, t.area, t.seats, t.status,
           o.id AS order_id, o.guests, o.total, o.opened_at, o.waiter_name,
           (SELECT COUNT(*) FROM order_items i WHERE i.order_id = o.id AND i.status = 'ready') AS ready_count,
           (SELECT COUNT(*) FROM order_items i WHERE i.order_id = o.id AND i.status IN ('pending','preparing')) AS cooking_count,
           (SELECT GROUP_CONCAT(kind) FROM calls c WHERE c.table_id = t.id AND c.resolved_at IS NULL) AS calls
    FROM tables t
    LEFT JOIN orders o ON o.table_id = t.id AND o.status = 'open'
    ORDER BY t.sort_order, t.name`).all();
  res.json(tables.map((t) => ({ ...moneyOut(t, ['total']), calls: t.calls ? t.calls.split(',') : [] })));
});

router.get('/tables/:id', (req, res) => {
  const table = getTable(req.params.id);
  const open = openOrderForTable(table.id);
  const calls = db.prepare('SELECT id, kind, created_at FROM calls WHERE table_id = ? AND resolved_at IS NULL').all(table.id);
  res.json({ table, order: open ? orderWithItems(open.id) : null, calls });
});

router.post('/tables/:id/open', (req, res) => {
  const table = getTable(req.params.id);
  if (table.status === 'cleaning') throw new HttpError(409, 'mustClean', { table: table.name });
  if (table.status === 'occupied' || openOrderForTable(table.id)) throw new HttpError(409, 'alreadyOccupied', { table: table.name });
  const guests = Math.max(1, Math.min(99, parseInt(req.body.guests, 10) || 1));
  const orderId = tx(() => {
    db.prepare("UPDATE tables SET status = 'occupied' WHERE id = ?").run(table.id);
    return db.prepare('INSERT INTO orders (table_id, table_name, waiter_id, waiter_name, guests) VALUES (?, ?, ?, ?, ?)')
      .run(table.id, table.name, req.user.id, req.user.name, guests).lastInsertRowid;
  });
  changedTable(table.id);
  res.json(orderWithItems(orderId));
});

// Sends a new round of items to the kitchen/bar.
router.post('/tables/:id/items', (req, res) => {
  const table = getTable(req.params.id);
  const order = requireOpenOrder(table);
  const items = Array.isArray(req.body.items) ? req.body.items : [];
  if (!items.length) throw new HttpError(400, 'noItems');

  const getProduct = db.prepare(`
    SELECT p.*, c.station FROM products p JOIN categories c ON c.id = p.category_id
    WHERE p.id = ? AND p.active = 1`);
  const rows = items.map((it) => {
    const product = getProduct.get(Number(it.productId));
    if (!product) throw new HttpError(400, 'productGone');
    if (!product.available) throw new HttpError(409, 'productUnavailable', { name: product.name, name_ar: product.name_ar });
    const qty = Math.max(1, Math.min(99, parseInt(it.qty, 10) || 1));
    return { product, qty, note: String(it.note || '').slice(0, 200).trim() };
  });

  tx(() => {
    const { batch } = db.prepare('SELECT COALESCE(MAX(batch), 0) + 1 AS batch FROM order_items WHERE order_id = ?').get(order.id);
    const insert = db.prepare('INSERT INTO order_items (order_id, product_id, name, name_ar, price, qty, note, station, batch) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)');
    for (const r of rows) insert.run(order.id, r.product.id, r.product.name, r.product.name_ar, r.product.price, r.qty, r.note, r.product.station, batch);
    recalcOrder(order.id);
  });
  notify.tables();
  notify.table(table.id);
  notify.kitchen({ newItems: true, stations: [...new Set(rows.map((r) => r.product.station))] });
  res.json(orderWithItems(order.id));
});

router.patch('/items/:id', (req, res) => {
  const item = db.prepare(`
    SELECT i.*, o.table_id, o.status AS order_status FROM order_items i JOIN orders o ON o.id = i.order_id
    WHERE i.id = ?`).get(Number(req.params.id));
  if (!item) throw new HttpError(404, 'itemNotFound');
  if (item.order_status !== 'open') throw new HttpError(409, 'orderClosed');
  const { status } = req.body;
  if (status === 'served') {
    if (item.status === 'cancelled') throw new HttpError(409, 'itemCancelled');
  } else if (status === 'cancelled') {
    // Once the kitchen has started cooking, only an admin can void the item.
    if (item.status !== 'pending' && req.user.role !== 'admin') {
      throw new HttpError(403, 'kitchenStarted');
    }
  } else {
    throw new HttpError(400, 'unsupportedStatus');
  }
  db.prepare("UPDATE order_items SET status = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?").run(status, item.id);
  recalcOrder(item.order_id);
  changedTable(item.table_id, { kitchen: true });
  res.json(orderWithItems(item.order_id));
});

router.post('/tables/:id/serve-ready', (req, res) => {
  const table = getTable(req.params.id);
  const order = requireOpenOrder(table);
  db.prepare("UPDATE order_items SET status = 'served', updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE order_id = ? AND status = 'ready'").run(order.id);
  changedTable(table.id, { kitchen: true });
  res.json(orderWithItems(order.id));
});

// Customer paid: order is closed and the table goes to "needs cleaning".
router.post('/tables/:id/close', (req, res) => {
  const table = getTable(req.params.id);
  const order = requireOpenOrder(table);
  const paymentMethod = ['cash', 'card', 'other'].includes(req.body.paymentMethod) ? req.body.paymentMethod : 'cash';
  const discount = Math.max(0, toCents(parseFloat(req.body.discount) || 0));
  const stillCooking = db.prepare("SELECT COUNT(*) AS n FROM order_items WHERE order_id = ? AND status IN ('pending','preparing')").get(order.id).n;
  if (stillCooking && !req.body.force) {
    throw new HttpError(409, 'stillCooking', { n: stillCooking });
  }
  tx(() => {
    db.prepare('UPDATE orders SET discount = ? WHERE id = ?').run(discount, order.id);
    recalcOrder(order.id);
    db.prepare("UPDATE order_items SET status = 'served', updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE order_id = ? AND status IN ('pending','preparing','ready')").run(order.id);
    db.prepare("UPDATE orders SET status = 'paid', payment_method = ?, closed_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?").run(paymentMethod, order.id);
    db.prepare("UPDATE tables SET status = 'cleaning' WHERE id = ?").run(table.id);
    db.prepare("UPDATE calls SET resolved_at = strftime('%Y-%m-%dT%H:%M:%fZ','now'), resolved_by = ? WHERE table_id = ? AND resolved_at IS NULL").run(req.user.id, table.id);
  });
  changedTable(table.id, { kitchen: true });
  notify.calls();
  res.json(orderWithItems(order.id));
});

// Opened by mistake / guests left before ordering.
router.post('/tables/:id/cancel', (req, res) => {
  const table = getTable(req.params.id);
  const order = requireOpenOrder(table);
  const active = db.prepare("SELECT COUNT(*) AS n FROM order_items WHERE order_id = ? AND status != 'cancelled'").get(order.id).n;
  if (active && req.user.role !== 'admin') throw new HttpError(403, 'hasItems');
  tx(() => {
    db.prepare("UPDATE order_items SET status = 'cancelled' WHERE order_id = ? AND status != 'served'").run(order.id);
    db.prepare("UPDATE orders SET status = 'cancelled', closed_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?").run(order.id);
    db.prepare("UPDATE tables SET status = ? WHERE id = ?").run(active ? 'cleaning' : 'available', table.id);
  });
  changedTable(table.id, { kitchen: true });
  res.json({ ok: true });
});

router.post('/tables/:id/clean', (req, res) => {
  const table = getTable(req.params.id);
  if (table.status !== 'cleaning') throw new HttpError(409, 'notCleaning', { table: table.name });
  db.prepare("UPDATE tables SET status = 'available' WHERE id = ?").run(table.id);
  changedTable(table.id);
  res.json({ ok: true });
});

router.post('/tables/:id/move', (req, res) => {
  const from = getTable(req.params.id);
  const to = getTable(req.body.toTableId);
  const order = requireOpenOrder(from);
  if (to.status !== 'available') throw new HttpError(409, 'notAvailable', { table: to.name });
  tx(() => {
    db.prepare('UPDATE orders SET table_id = ?, table_name = ? WHERE id = ?').run(to.id, to.name, order.id);
    db.prepare("UPDATE tables SET status = 'occupied' WHERE id = ?").run(to.id);
    db.prepare("UPDATE tables SET status = 'cleaning' WHERE id = ?").run(from.id);
    db.prepare('UPDATE calls SET table_id = ? WHERE table_id = ? AND resolved_at IS NULL').run(to.id, from.id);
  });
  changedTable(from.id, { kitchen: true });
  notify.table(to.id);
  res.json({ ok: true, tableId: to.id });
});

router.get('/calls', (_req, res) => {
  res.json(db.prepare(`
    SELECT c.id, c.kind, c.created_at, t.id AS table_id, t.name AS table_name
    FROM calls c JOIN tables t ON t.id = c.table_id
    WHERE c.resolved_at IS NULL ORDER BY c.created_at`).all());
});

router.post('/calls/:id/resolve', (req, res) => {
  const call = db.prepare('SELECT * FROM calls WHERE id = ?').get(Number(req.params.id));
  if (!call) throw new HttpError(404, 'callNotFound');
  db.prepare("UPDATE calls SET resolved_at = strftime('%Y-%m-%dT%H:%M:%fZ','now'), resolved_by = ? WHERE id = ?").run(req.user.id, call.id);
  notify.calls();
  changedTable(call.table_id);
  res.json({ ok: true });
});

module.exports = { router };
