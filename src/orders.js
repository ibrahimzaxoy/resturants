// Shared order logic used by the waiter, kitchen, admin and public routes.
const { db, getSettings } = require('./db');

const round2 = (n) => Math.round(n * 100) / 100;

function openOrderForTable(tableId) {
  return db.prepare("SELECT * FROM orders WHERE table_id = ? AND status = 'open' ORDER BY id DESC LIMIT 1").get(tableId) || null;
}

function orderItems(orderId) {
  return db.prepare('SELECT * FROM order_items WHERE order_id = ? ORDER BY batch, id').all(orderId);
}

// Recalculates and stores subtotal/tax/total from non-cancelled items.
function recalcOrder(orderId) {
  const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);
  if (!order) return null;
  const { sum } = db.prepare(
    "SELECT COALESCE(SUM(price * qty), 0) AS sum FROM order_items WHERE order_id = ? AND status != 'cancelled'"
  ).get(orderId);
  const taxRate = parseFloat(getSettings().tax_rate) || 0;
  const subtotal = round2(sum);
  const discount = Math.min(order.discount || 0, subtotal);
  const tax = round2((subtotal - discount) * taxRate / 100);
  const total = round2(subtotal - discount + tax);
  db.prepare('UPDATE orders SET subtotal = ?, discount = ?, tax = ?, total = ? WHERE id = ?').run(subtotal, discount, tax, total, orderId);
  return { ...order, subtotal, discount, tax, total };
}

function orderWithItems(orderId) {
  const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);
  if (!order) return null;
  return { ...order, items: orderItems(orderId) };
}

module.exports = { round2, openOrderForTable, orderItems, recalcOrder, orderWithItems };
