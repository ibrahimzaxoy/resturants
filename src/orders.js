// Shared order logic used by the waiter, kitchen, admin and public routes.
const { db, getSettings } = require('./db');
const { moneyOut, ORDER_MONEY, ITEM_MONEY } = require('./money');

// Raw row: amounts in cents.
function openOrderForTable(tableId) {
  return db.prepare("SELECT * FROM orders WHERE table_id = ? AND status = 'open' ORDER BY id DESC LIMIT 1").get(tableId) || null;
}

function orderItems(orderId) {
  return db.prepare('SELECT * FROM order_items WHERE order_id = ? ORDER BY batch, id').all(orderId).map((i) => moneyOut(i, ITEM_MONEY));
}

// Recalculates and stores subtotal/tax/total from non-cancelled items, all in whole cents.
function recalcOrder(orderId) {
  const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);
  if (!order) return null;
  const { sum } = db.prepare(
    "SELECT COALESCE(SUM(price * qty), 0) AS sum FROM order_items WHERE order_id = ? AND status != 'cancelled'"
  ).get(orderId);
  const taxRate = parseFloat(getSettings().tax_rate) || 0;
  const subtotal = sum;
  const discount = Math.min(order.discount || 0, subtotal);
  const tax = Math.round((subtotal - discount) * taxRate / 100);
  const total = subtotal - discount + tax;
  db.prepare('UPDATE orders SET subtotal = ?, discount = ?, tax = ?, total = ? WHERE id = ?').run(subtotal, discount, tax, total, orderId);
  return moneyOut({ ...order, subtotal, discount, tax, total }, ORDER_MONEY);
}

function orderWithItems(orderId) {
  const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);
  if (!order) return null;
  return { ...moneyOut(order, ORDER_MONEY), items: orderItems(orderId) };
}

module.exports = { openOrderForTable, orderItems, recalcOrder, orderWithItems };
