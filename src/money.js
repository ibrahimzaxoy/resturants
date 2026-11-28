// Amounts are stored as integer cents so totals never pick up floating-point errors.
// The API still sends and receives normal amounts (12.5), so the screens need no changes.

const ORDER_MONEY = ['subtotal', 'discount', 'tax', 'total'];
const ITEM_MONEY = ['price'];

// Shifting the decimal point in the string avoids float surprises such as 1.005 * 100 = 100.4999.
function toCents(amount) {
  const n = Number(amount) || 0;
  const shifted = Number(`${n}e2`);
  return Math.round(Number.isFinite(shifted) ? shifted : n * 100);
}

const fromCents = (cents) => (Number(cents) || 0) / 100;

// Returns a copy of `row` with the given cent fields turned into amounts.
function moneyOut(row, fields) {
  if (!row) return row;
  const out = { ...row };
  for (const f of fields) if (out[f] != null) out[f] = fromCents(out[f]);
  return out;
}

module.exports = { toCents, fromCents, moneyOut, ORDER_MONEY, ITEM_MONEY };
