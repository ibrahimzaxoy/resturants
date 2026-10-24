/* global App, I18N, t */
const { api, esc, money, toast, modal } = App;
const loc = I18N.loc;
const view = document.getElementById('view');
const bar = document.getElementById('bar');
const titleEl = document.getElementById('title');
const backBtn = document.getElementById('back');

const state = {
  screen: 'tables', // tables | table | add
  tableId: null,
  filter: 'all',
  tables: [],
  detail: null, // { table, order, calls }
  menu: { categories: [], products: [] },
  category: null,
  search: '',
  carts: {}, // tableId -> [{ productId, name, name_ar, price, qty, note }]
  calls: [],
};

const ITEM_BADGE = { pending: '', preparing: 'warn', ready: 'info', served: 'ok', cancelled: 'danger' };
const itemBadge = (status) => `<span class="badge ${ITEM_BADGE[status]}">${esc(t(`item_${status}`))}${status === 'ready' ? ' ✓' : ''}</span>`;
const callLabel = (kind) => (kind === 'bill' ? `💳 ${t('wantsBill')}` : `🙋 ${t('callingWaiter')}`);

const cart = () => (state.carts[state.tableId] ||= []);
const cartCount = () => cart().reduce((n, l) => n + l.qty, 0);
const cartTotal = () => cart().reduce((n, l) => n + l.qty * l.price, 0);

function setHeader(title, back) {
  titleEl.innerHTML = title;
  backBtn.classList.toggle('hidden', !back);
}
function setBar(html) {
  bar.innerHTML = html || '';
  bar.classList.toggle('hidden', !html);
}

// ------------------------------------------------------------------ navigation
function show(screen, tableId = state.tableId) {
  state.screen = screen;
  state.tableId = tableId;
  history.replaceState(null, '', screen === 'tables' ? '#' : `#${screen}/${tableId}`);
  window.scrollTo(0, 0);
  return refresh();
}

async function refresh() {
  try {
    if (state.screen === 'tables') {
      state.tables = await api('GET', '/api/waiter/tables');
      renderTables();
    } else {
      state.detail = await api('GET', `/api/waiter/tables/${state.tableId}`);
      if (state.screen === 'table') renderTable(); else renderAdd();
    }
  } catch (err) {
    toast(err.message, 'error');
    if (err.status === 404) show('tables');
  }
}

backBtn.onclick = () => {
  if (state.screen === 'add') show('table');
  else show('tables');
};

// ------------------------------------------------------------------ tables grid
function renderTables() {
  setHeader(App.brandHtml(), false);
  setBar('');
  const counts = { available: 0, occupied: 0, cleaning: 0 };
  state.tables.forEach((tb) => counts[tb.status]++);
  const visible = state.tables.filter((tb) => state.filter === 'all' || tb.status === state.filter
    || (state.filter === 'attention' && (tb.ready_count || tb.calls.length)));
  const areas = [...new Set(visible.map((tb) => tb.area))];
  const attention = state.tables.filter((tb) => tb.ready_count || tb.calls.length).length;

  view.innerHTML = `
    <div class="chips">
      ${[['all', t('filterAll', { n: state.tables.length })], ['available', t('filterFree', { n: counts.available })], ['occupied', t('filterOccupied', { n: counts.occupied })],
         ['cleaning', t('filterCleaning', { n: counts.cleaning })], ['attention', t('filterAttention', { n: attention })]]
        .map(([k, l]) => `<button class="chip ${state.filter === k ? 'active' : ''}" data-filter="${k}">${esc(l)}</button>`).join('')}
    </div>
    ${areas.map((area) => `
      <div class="section-title">${esc(area)}</div>
      <div class="tables-grid">${visible.filter((tb) => tb.area === area).map(tileHtml).join('')}</div>`).join('')
      || `<div class="empty">${t('noTablesHere')}</div>`}
    <div class="legend" style="margin-top:20px">
      <span><i style="background:var(--ok)"></i>${t('legendFree')}</span><span><i style="background:var(--warn)"></i>${t('legendOccupied')}</span><span><i style="background:var(--info)"></i>${t('legendCleaning')}</span>
    </div>`;
}

function tileHtml(tb) {
  const badges = [];
  if (tb.status === 'occupied') {
    if (tb.ready_count) badges.push(`<span class="badge info">🍽 ${esc(t('nReady', { n: tb.ready_count }))}</span>`);
    if (tb.cooking_count) badges.push(`<span class="badge warn">🔥 ${tb.cooking_count}</span>`);
  }
  if (tb.status === 'cleaning') badges.push(`<span class="badge info">🧽 ${esc(t('tapWhenClean'))}</span>`);
  tb.calls.forEach((c) => badges.push(`<span class="badge danger">${c === 'bill' ? `💳 ${esc(t('bill'))}` : `🙋 ${esc(t('call'))}`}</span>`));
  const meta = tb.status === 'occupied'
    ? `${esc(t('nGuests', { n: tb.guests }))} · ${App.timeAgo(tb.opened_at)}<br><strong>${money(tb.total)}</strong>`
    : esc(t('nSeats', { n: tb.seats }));
  return `<button class="tile ${tb.status} ${tb.calls.length || tb.ready_count ? 'alerting' : ''}" data-table="${tb.id}">
    <div class="tname">${esc(tb.name)}</div><div class="tmeta">${meta}</div><div class="tbadges">${badges.join('')}</div>
  </button>`;
}

async function onTileClick(id) {
  const tb = state.tables.find((x) => x.id === id);
  if (!tb) return;
  if (tb.status === 'occupied') return show('table', id);
  if (tb.status === 'cleaning') {
    const ok = await App.confirm(t('isClean', { table: tb.name }), t('isCleanHelp'), t('yesClean'), 'ok');
    if (ok) {
      try { await api('POST', `/api/waiter/tables/${id}/clean`); toast(t('tableFree', { table: tb.name }), 'ok'); refresh(); } catch (err) { toast(err.message, 'error'); }
    }
    return;
  }
  // Free table: seat guests.
  const opened = await modal({
    title: t('seatGuests', { table: tb.name }),
    body: `<p class="muted small" style="margin:0">${t('howManyGuests')}</p>
      <div class="guest-picks">${[1, 2, 3, 4, 5, 6, 7, 8].map((n) => `<button type="button" class="btn ${n === Math.min(2, tb.seats) ? 'primary' : ''}" data-g="${n}">${n}</button>`).join('')}</div>
      <input type="hidden" name="guests" value="${Math.min(2, tb.seats)}">`,
    okText: t('openTable'),
    onMount: (form) => form.querySelectorAll('[data-g]').forEach((b) => {
      b.onclick = () => {
        form.guests.value = b.dataset.g;
        form.querySelectorAll('[data-g]').forEach((x) => x.classList.toggle('primary', x === b));
      };
    }),
    onOk: (form) => api('POST', `/api/waiter/tables/${id}/open`, { guests: form.guests.value }),
  });
  if (opened) show('add', id);
}

view.addEventListener('click', (e) => {
  const f = e.target.closest('[data-filter]');
  if (f) { state.filter = f.dataset.filter; renderTables(); return; }
  const tile = e.target.closest('[data-table]');
  if (tile) onTileClick(Number(tile.dataset.table));
});

// ------------------------------------------------------------------ table detail
function renderTable() {
  const { table, order, calls } = state.detail;
  if (!order) {
    // Table was closed or moved from another device.
    toast(t('noOpenOrderOn', { table: table.name }));
    return show('tables');
  }
  setHeader(`<strong style="font-size:1.15rem">${esc(table.name)}</strong> <span class="muted small">· ${esc(t('nGuests', { n: order.guests }))} · ${esc(order.waiter_name)}</span>`, true);
  const rounds = {};
  order.items.forEach((i) => (rounds[i.batch] ||= []).push(i));
  const readyCount = order.items.filter((i) => i.status === 'ready').length;

  view.innerHTML = `
    ${calls.map((c) => `<div class="card pad row" style="margin-bottom:10px;border-color:var(--danger);background:var(--danger-bg)">
        <strong style="flex:1">${esc(callLabel(c.kind))}</strong><span class="small muted">${App.timeAgo(c.created_at)}</span>
        <button class="btn sm" data-resolve="${c.id}">${t('done')}</button></div>`).join('')}
    ${readyCount ? `<button class="btn ok block lg" style="margin-bottom:12px" data-serve-all>🍽 ${esc(t('serveAllReady', { n: readyCount }))}</button>` : ''}
    <div class="card">
      ${order.items.length ? Object.entries(rounds).map(([batch, items]) => `
        <div class="round-head">${esc(t('roundAt', { n: batch, time: App.fmtTime(items[0].created_at) }))}</div>
        ${items.map((i) => `<div class="item-row ${i.status}">
          <div class="qty">${i.qty}×</div>
          <div class="info"><div><strong>${esc(loc(i, 'name'))}</strong></div>${i.note ? `<div class="note">📝 ${esc(i.note)}</div>` : ''}
            <div class="small muted">${money(i.price * i.qty)}</div></div>
          <div class="row" style="flex-direction:column;align-items:flex-end;gap:6px">${itemBadge(i.status)}
            ${i.status === 'ready' ? `<button class="btn sm ok" data-served="${i.id}">${t('served')}</button>` : ''}
            ${['pending', 'preparing'].includes(i.status) ? `<button class="btn sm ghost" data-cancel-item="${i.id}">${t('cancel')}</button>` : ''}
          </div>
        </div>`).join('')}`).join('') : `<div class="empty">${t('noItemsYet')}</div>`}
      <div class="totals" style="border-top:1px solid var(--border)">
        <div class="row"><span class="muted">${t('subtotal')}</span><span class="num">${money(order.subtotal)}</span></div>
        ${order.tax ? `<div class="row"><span class="muted">${t('tax')}</span><span class="num">${money(order.tax)}</span></div>` : ''}
        <div class="row grand"><span>${t('total')}</span><span class="num">${money(order.total)}</span></div>
      </div>
    </div>
    <div class="row wrap" style="margin-top:14px">
      <button class="btn" data-print>🖨️ ${t('printBill')}</button>
      <button class="btn" data-move>↔ ${t('moveTable')}</button>
      ${order.items.every((i) => i.status === 'cancelled') ? `<button class="btn ghost" data-cancel-order>${t('cancelTable')}</button>` : ''}
    </div>`;
  setBar(`<button class="btn lg" data-close>💳 ${t('billAndClose')}</button><button class="btn primary lg" data-add>+ ${t('addItems')}</button>`);
}

async function tableAction(e) {
  const el = e.target.closest('[data-served],[data-cancel-item],[data-serve-all],[data-resolve],[data-print],[data-move],[data-cancel-order],[data-close],[data-add]');
  if (!el || state.screen !== 'table') return;
  const { table, order } = state.detail;
  try {
    if (el.dataset.served) await api('PATCH', `/api/waiter/items/${el.dataset.served}`, { status: 'served' });
    else if (el.dataset.cancelItem) {
      const item = order.items.find((i) => String(i.id) === el.dataset.cancelItem);
      if (!(await App.confirm(t('cancelItemQ'), t('cancelItemWarn', { item: `${item.qty}× ${loc(item, 'name')}` }), t('cancelItem'), 'danger'))) return;
      await api('PATCH', `/api/waiter/items/${item.id}`, { status: 'cancelled' });
      toast(t('itemCancelledToast'));
    } else if (el.hasAttribute('data-serve-all')) await api('POST', `/api/waiter/tables/${table.id}/serve-ready`);
    else if (el.dataset.resolve) await api('POST', `/api/waiter/calls/${el.dataset.resolve}/resolve`);
    else if (el.hasAttribute('data-print')) return App.printReceipt(order);
    else if (el.hasAttribute('data-add')) return show('add');
    else if (el.hasAttribute('data-move')) return moveTable();
    else if (el.hasAttribute('data-close')) return closeBill();
    else if (el.hasAttribute('data-cancel-order')) {
      if (!(await App.confirm(t('cancelTableQ', { table: table.name }), t('cancelTableWarn'), t('cancelTable'), 'danger'))) return;
      await api('POST', `/api/waiter/tables/${table.id}/cancel`);
      return show('tables');
    }
    refresh();
  } catch (err) { toast(err.message, 'error'); }
}
view.addEventListener('click', tableAction);
bar.addEventListener('click', tableAction);

async function moveTable() {
  const { table } = state.detail;
  const free = (await api('GET', '/api/waiter/tables')).filter((tb) => tb.status === 'available');
  if (!free.length) return toast(t('noFreeTables'), 'error');
  const moved = await modal({
    title: t('moveTo', { table: table.name }),
    body: `<div class="guest-picks">${free.map((tb) => `<button type="button" class="btn" data-to="${tb.id}">${esc(tb.name)}</button>`).join('')}</div>
      <input type="hidden" name="to"><p class="small muted">${esc(t('moveHelp', { table: table.name }))}</p>`,
    okText: t('move'),
    onMount: (form) => form.querySelectorAll('[data-to]').forEach((b) => {
      b.onclick = () => { form.to.value = b.dataset.to; form.querySelectorAll('[data-to]').forEach((x) => x.classList.toggle('primary', x === b)); };
    }),
    onOk: async (form) => {
      if (!form.to.value) throw new Error(t('chooseTable'));
      return api('POST', `/api/waiter/tables/${table.id}/move`, { toTableId: form.to.value });
    },
  });
  if (moved) { toast(t('tableMoved'), 'ok'); show('table', moved.tableId); }
}

async function closeBill(force = false) {
  const { table, order } = state.detail;
  const taxRate = parseFloat(App.settings.tax_rate) || 0;
  const done = await modal({
    title: t('billFor', { table: table.name }),
    body: `
      <div class="totals card" style="padding:12px">
        <div class="row"><span class="muted">${t('subtotal')}</span><span class="num">${money(order.subtotal)}</span></div>
        <div class="row"><span class="muted">${t('discount')}</span><span class="num" id="disc-v">-${money(0)}</span></div>
        ${taxRate ? `<div class="row"><span class="muted">${t('tax')} (${taxRate}%)</span><span class="num" id="tax-v"></span></div>` : ''}
        <div class="row grand"><span>${t('total')}</span><span class="num" id="total-v"></span></div>
      </div>
      <label class="field"><span>${t('discountAmount')}</span><input name="discount" type="number" min="0" step="0.01" value="0" inputmode="decimal"></label>
      <div class="field"><span class="small muted" style="font-weight:600">${t('paymentMethod')}</span>
        <div class="pay-options">
          <label><input type="radio" name="pm" value="cash" checked>💵 ${t('pay_cash')}</label>
          <label><input type="radio" name="pm" value="card">💳 ${t('pay_card')}</label>
          <label><input type="radio" name="pm" value="other">${t('pay_other')}</label>
        </div></div>
      <p class="small muted">${t('afterPayment')}</p>`,
    okText: t('confirmPayment'), okClass: 'ok',
    onMount: (form) => {
      const update = () => {
        const d = Math.min(Math.max(0, parseFloat(form.discount.value) || 0), order.subtotal);
        const tax = Math.round((order.subtotal - d) * taxRate) / 100;
        form.querySelector('#disc-v').textContent = `-${money(d)}`;
        if (taxRate) form.querySelector('#tax-v').textContent = money(tax);
        form.querySelector('#total-v').textContent = money(order.subtotal - d + tax);
      };
      form.discount.addEventListener('input', update);
      update();
    },
    onOk: (form) => api('POST', `/api/waiter/tables/${table.id}/close`, {
      paymentMethod: form.pm.value, discount: form.discount.value, force,
    }).catch(async (err) => {
      if (err.code === 'stillCooking' && !force) return { retry: true, message: err.message };
      throw err;
    }),
  });
  if (done && done.retry) {
    if (await App.confirm(t('itemsInKitchen'), done.message, t('closeAnyway'), 'danger')) return closeBill(true);
    return;
  }
  if (done) {
    toast(t('paidNeedsCleaning', { table: table.name }), 'ok');
    show('tables');
  }
}

// ------------------------------------------------------------------ add items
function renderAdd() {
  const { table, order } = state.detail;
  if (!order) return show('tables');
  setHeader(`<strong style="font-size:1.15rem">${esc(t('addTo', { table: table.name }))}</strong>`, true);
  const { categories, products } = state.menu;
  if (!state.category && categories.length) state.category = categories[0].id;
  const q = state.search.trim().toLowerCase();
  const list = products.filter((p) => (q ? `${p.name} ${p.name_ar}`.toLowerCase().includes(q) : p.category_id === state.category));
  const inCart = Object.fromEntries(cart().reduce((m, l) => m.set(l.productId, (m.get(l.productId) || 0) + l.qty), new Map()));

  view.innerHTML = `
    <div class="sticky-sub stack">
      <input type="search" id="search" placeholder="${esc(t('searchMenu'))}" value="${esc(state.search)}">
      <div class="cat-tiles">${categories.map((c) => `
        <button class="cat-tile ${!q && c.id === state.category ? 'active' : ''}" data-cat="${c.id}">
          ${thumb(c, 'cat-img')}<span>${esc(loc(c, 'name'))}</span>
        </button>`).join('')}</div>
    </div>
    <div class="products-grid">${list.map((p) => `
      <button class="prod ${p.available ? '' : 'out'}" data-prod="${p.id}" ${p.available ? '' : 'disabled'}>
        ${inCart[p.id] ? `<span class="count">${inCart[p.id]}</span>` : ''}
        ${thumb(p, 'pimg')}
        <span class="pname">${esc(loc(p, 'name'))}</span>
        ${p.available ? '' : `<span class="badge danger">${t('outOfStock')}</span>`}
        <span class="pprice">${money(p.price)}</span>
      </button>`).join('') || `<div class="empty">${t('noProducts')}</div>`}</div>`;
  const s = document.getElementById('search');
  s.oninput = () => { state.search = s.value; renderAddKeepFocus(); };
  setBar(cartCount()
    ? `<button class="btn primary lg" data-cart>${esc(t('reviewSend', { n: cartCount() }))} · ${money(cartTotal())}</button>`
    : `<button class="btn lg" disabled>${t('tapToAdd')}</button>`);
}

// Photo for a product/category, or its first letter on a tinted tile when it has none.
function thumb(item, cls) {
  const name = loc(item, 'name');
  return item.image
    ? `<img class="${cls}" src="${esc(item.image)}" alt="" loading="lazy">`
    : `<span class="${cls} no-img">${esc(name.slice(0, 1))}</span>`;
}

function renderAddKeepFocus() {
  const pos = document.getElementById('search').selectionStart;
  renderAdd();
  const s = document.getElementById('search');
  s.focus();
  s.setSelectionRange(pos, pos);
}

function addToCart(productId) {
  const p = state.menu.products.find((x) => x.id === productId);
  if (!p || !p.available) return;
  const line = cart().find((l) => l.productId === productId && !l.note);
  if (line) line.qty++;
  else cart().push({ productId, name: p.name, name_ar: p.name_ar, price: p.price, qty: 1, note: '' });
  if (navigator.vibrate) navigator.vibrate(15);
  renderAdd();
}

async function reviewCart() {
  const { table } = state.detail;
  const draw = (form) => {
    const box = form.querySelector('#lines');
    box.innerHTML = cart().length ? cart().map((l, i) => `
      <div class="cart-line">
        <div class="row">${thumb(state.menu.products.find((p) => p.id === l.productId) || l, 'line-img')}<strong style="flex:1">${esc(loc(l, 'name'))}</strong>
          <div class="qty-ctrl"><button type="button" data-dec="${i}">−</button><span>${l.qty}</span><button type="button" data-inc="${i}">+</button></div>
          <span class="num" style="min-width:70px;text-align:end">${money(l.qty * l.price)}</span></div>
        <input data-note="${i}" placeholder="${esc(t('notePh'))}" value="${esc(l.note)}">
      </div>`).join('') : `<div class="empty">${t('cartEmpty')}</div>`;
    form.querySelector('#cart-total').textContent = money(cartTotal());
  };
  const sent = await modal({
    title: t('newItemsFor', { table: table.name }),
    body: `<div id="lines"></div><div class="row" style="justify-content:space-between;font-weight:800;font-size:1.1rem"><span>${t('total')}</span><span id="cart-total"></span></div>`,
    okText: `${t('sendToKitchen')} 🔥`, cancelText: t('keepAdding'),
    onMount: (form) => {
      draw(form);
      form.addEventListener('click', (e) => {
        const inc = e.target.dataset.inc; const dec = e.target.dataset.dec;
        if (inc !== undefined) cart()[inc].qty++;
        if (dec !== undefined) { cart()[dec].qty--; if (cart()[dec].qty <= 0) cart().splice(dec, 1); }
        if (inc !== undefined || dec !== undefined) draw(form);
      });
      form.addEventListener('input', (e) => { const i = e.target.dataset.note; if (i !== undefined) cart()[i].note = e.target.value; });
    },
    onOk: async () => {
      if (!cart().length) throw new Error(t('nothingToSend'));
      await api('POST', `/api/waiter/tables/${table.id}/items`, { items: cart().map(({ productId, qty, note }) => ({ productId, qty, note })) });
      return true;
    },
  });
  if (sent) {
    state.carts[state.tableId] = [];
    toast(`${t('sentToKitchen')} ✓`, 'ok');
    state.search = '';
    show('table');
  } else if (state.screen === 'add') renderAdd();
}

view.addEventListener('click', (e) => {
  if (state.screen !== 'add') return;
  const c = e.target.closest('[data-cat]');
  if (c) { state.category = Number(c.dataset.cat); state.search = ''; renderAdd(); return; }
  const p = e.target.closest('[data-prod]');
  if (p) addToCart(Number(p.dataset.prod));
});
bar.addEventListener('click', (e) => { if (e.target.closest('[data-cart]')) reviewCart(); });

// ------------------------------------------------------------------ customer calls
async function loadCalls() {
  state.calls = await api('GET', '/api/waiter/calls');
  const el = document.getElementById('calls-count');
  el.textContent = state.calls.length;
  el.classList.toggle('hidden', !state.calls.length);
}

document.getElementById('calls-btn').onclick = async () => {
  await loadCalls();
  modal({
    title: t('customerRequests'),
    body: state.calls.length ? state.calls.map((c) => `<div class="row card pad">
        <strong style="flex:1">${esc(c.table_name)} · ${esc(callLabel(c.kind))}</strong><span class="small muted">${App.timeAgo(c.created_at)}</span>
        <button type="button" class="btn sm" data-open-table="${c.table_id}">${t('open')}</button>
        <button type="button" class="btn sm ok" data-done="${c.id}">${t('done')}</button></div>`).join('') : `<div class="empty">${t('noRequests')} 👍</div>`,
    okText: '', cancelText: t('close'),
    onMount: (form) => form.addEventListener('click', async (e) => {
      const done = e.target.dataset.done;
      const open = e.target.dataset.openTable;
      if (done) {
        await api('POST', `/api/waiter/calls/${done}/resolve`).catch((err) => toast(err.message, 'error'));
        e.target.closest('.row').remove();
      }
      if (open) {
        form.parentElement.remove();
        const tb = (await api('GET', '/api/waiter/tables')).find((x) => x.id === Number(open));
        if (tb && tb.status === 'occupied') show('table', tb.id); else show('tables');
      }
    }),
  });
};

// ------------------------------------------------------------------ boot
(async () => {
  await App.requireUser('waiter');
  await App.loadSettings();
  I18N.translatePage();
  document.title = `${App.restaurantName()} · ${t('role_waiter')}`;
  document.getElementById('logout').onclick = App.logout;
  state.menu = await api('GET', '/api/waiter/menu');

  const [screen, id] = location.hash.slice(1).split('/');
  if (['table', 'add'].includes(screen) && id) show(screen, Number(id)); else show('tables');
  loadCalls();

  const socket = App.connectSocket();
  let timer = null;
  const soon = () => { clearTimeout(timer); timer = setTimeout(() => { if (!document.querySelector('.modal-backdrop')) refresh(); }, 250); };
  socket.on('tables:changed', () => { if (state.screen === 'tables') soon(); });
  socket.on('table:changed', ({ tableId }) => { if (state.screen !== 'tables' && tableId === state.tableId) soon(); });
  socket.on('calls:changed', () => { loadCalls(); soon(); });
  socket.on('menu:changed', async () => { state.menu = await api('GET', '/api/waiter/menu'); if (state.screen === 'add') renderAdd(); });
  socket.on('settings:changed', () => App.loadSettings());
  socket.on('items:ready', ({ tableName, items }) => {
    toast(`🍽 ${t('readyAlert', { table: tableName, items: items.map((i) => `${i.qty}× ${loc(i, 'name')}`).join(I18N.lang === 'ar' ? '، ' : ', ') })}`, 'alert');
    App.beep(2);
    if (navigator.vibrate) navigator.vibrate([200, 100, 200]);
  });
  socket.on('call:new', ({ tableName, kind }) => {
    toast(`${tableName}: ${callLabel(kind)}`, 'alert');
    App.beep(3);
    if (navigator.vibrate) navigator.vibrate([300, 100, 300]);
    loadCalls();
  });
  socket.on('connect', () => { refresh(); loadCalls(); });
  // Keep the "x min" timers fresh.
  setInterval(() => { if (state.screen === 'tables' && !document.querySelector('.modal-backdrop')) renderTables(); }, 60000);
})();
