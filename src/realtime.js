// Socket.IO wiring. Clients mostly receive "something changed" signals and refetch,
// which keeps every screen consistent without duplicating state on the server.
const { Server } = require('socket.io');
const { db } = require('./db');
const { userFromCookieHeader } = require('./auth');

let io = null;

function init(httpServer) {
  io = new Server(httpServer);
  io.on('connection', (socket) => {
    const user = userFromCookieHeader(socket.handshake.headers.cookie);
    if (user && !user.mustChangePassword) {
      socket.join(`staff:${user.role}`);
      if (user.role === 'admin') ['waiter', 'kitchen'].forEach((r) => socket.join(`staff:${r}`));
    }
    // Customers' phones identify their table with the QR token.
    const tableToken = socket.handshake.auth && socket.handshake.auth.tableToken;
    if (tableToken) {
      const table = db.prepare('SELECT id FROM tables WHERE token = ?').get(String(tableToken));
      if (table) socket.join(`table:${table.id}`);
    }
  });
  return io;
}

function emit(room, event, payload = {}) {
  if (!io) return;
  (room ? io.to(room) : io).emit(event, payload);
}

const notify = {
  // Table grid / statuses changed (open, close, clean, move, new items...).
  tables: () => emit('staff:waiter', 'tables:changed'),
  // A specific table's order changed: waiters looking at it and the customer's phone refetch.
  table: (tableId) => {
    emit('staff:waiter', 'table:changed', { tableId });
    emit(`table:${tableId}`, 'table:changed', { tableId });
  },
  kitchen: (opts = {}) => emit('staff:kitchen', 'kitchen:changed', opts),
  ready: (payload) => emit('staff:waiter', 'items:ready', payload),
  call: (payload) => emit('staff:waiter', 'call:new', payload),
  calls: () => emit('staff:waiter', 'calls:changed'),
  menu: () => emit(null, 'menu:changed'),
  settings: () => emit(null, 'settings:changed'),
};

module.exports = { init, notify };
