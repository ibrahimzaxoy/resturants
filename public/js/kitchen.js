/* global App, I18N, t */
const { api, esc, toast } = App;
const loc = I18N.loc;

let station = '';
try { station = localStorage.getItem('kds-station') || ''; } catch { /* storage blocked */ }
let items = [];
let soundOn = false;

const NEXT = { pending: 'preparing', preparing: 'ready', ready: 'preparing' };

// One ticket per order + round + station, placed by its least advanced item.
function tickets() {
  const map = new Map();
  for (const it of items) {
    const key = `${it.order_id}-${it.batch}-${it.station}`;
    if (!map.has(key)) map.set(key, { key, table: it.table_name, waiter: it.waiter_name, station: it.station, batch: it.batch, created: it.created_at, items: [] });
    map.get(key).items.push(it);
  }
  return [...map.values()].map((tk) => {
    const s = tk.items.map((i) => i.status);
    tk.column = s.includes('pending') ? 'new' : s.includes('preparing') ? 'cooking' : 'done';
    return tk;
  });
}

function ticketHtml(tk) {
  const mins = App.minutesSince(tk.created);
  const timerCls = tk.column === 'done' ? '' : mins >= 20 ? 'very-late' : mins >= 10 ? 'late' : '';
  const ids = (status) => tk.items.filter((i) => !status || i.status === status).map((i) => i.id).join(',');
  const foot = {
    new: `<button class="btn" data-bulk="${ids('pending')}" data-to="preparing">${t('startCooking')}</button><button class="btn ok" data-bulk="${ids()}" data-to="ready">${t('allReady')}</button>`,
    cooking: `<button class="btn ok lg" data-bulk="${ids()}" data-to="ready">✓ ${t('ready')}</button>`,
    done: `<button class="btn sm ghost" data-bulk="${ids('ready')}" data-to="preparing">${t('undo')}</button>`,
  }[tk.column];
  return `<article class="ticket ${tk.column}">
    <div class="ticket-head"><span class="tt">${esc(tk.table)}</span>
      <span class="small muted">${esc(t('roundShort', { n: tk.batch }))} · ${esc(tk.waiter)}${station ? '' : ` · ${tk.station === 'bar' ? '🥤' : '🔥'}`}</span>
      <span class="timer ${timerCls}">${esc(t('minShort', { n: mins }))}</span></div>
    ${tk.items.map((i) => `<div class="ticket-item ${i.status}" data-item="${i.id}" data-status="${i.status}">
      <span class="q">${i.qty}×</span><span class="n">${esc(loc(i, 'name'))}${i.note ? `<span class="note">⚠ ${esc(i.note)}</span>` : ''}</span>
      <span>${i.status === 'preparing' ? '🔥' : i.status === 'ready' ? '✅' : ''}</span></div>`).join('')}
    <div class="ticket-foot">${foot}</div>
  </article>`;
}

function render() {
  const all = tickets();
  for (const col of ['new', 'cooking', 'done']) {
    const list = all.filter((tk) => tk.column === col);
    document.getElementById(`c-${col}`).innerHTML = list.map(ticketHtml).join('') || `<div class="empty small">${t('nothingHere')}</div>`;
    document.getElementById(`n-${col}`).textContent = list.length;
  }
  document.querySelectorAll('[data-station]').forEach((b) => b.classList.toggle('active', b.dataset.station === station));
}

async function load() {
  items = await api('GET', `/api/kitchen/items${station ? `?station=${station}` : ''}`);
  render();
}

async function setStatus(ids, status) {
  try {
    await api('POST', '/api/kitchen/items/status', { ids, status });
    await load();
  } catch (err) { toast(err.message, 'error'); }
}

document.querySelector('.board').addEventListener('click', (e) => {
  const bulk = e.target.closest('[data-bulk]');
  if (bulk) {
    const ids = bulk.dataset.bulk.split(',').filter(Boolean).map(Number);
    if (ids.length) setStatus(ids, bulk.dataset.to);
    return;
  }
  const item = e.target.closest('[data-item]');
  if (item) setStatus([Number(item.dataset.item)], NEXT[item.dataset.status]);
});

document.getElementById('stations').addEventListener('click', (e) => {
  const b = e.target.closest('[data-station]');
  if (!b) return;
  station = b.dataset.station;
  try { localStorage.setItem('kds-station', station); } catch { /* storage blocked */ }
  load();
});

const soundBtn = document.getElementById('sound');
const drawSound = () => { soundBtn.textContent = soundOn ? `🔔 ${t('soundOn')}` : `🔇 ${t('enableSound')}`; };
soundBtn.onclick = () => {
  soundOn = !soundOn;
  drawSound();
  if (soundOn) App.beep(1);
};

document.getElementById('stock').onclick = async () => {
  const products = await api('GET', '/api/kitchen/products');
  App.modal({
    title: t('outOfStockTitle'),
    body: `<p class="small muted" style="margin:0">${t('outOfStockHelp')}</p>
      <div class="card">${products.map((p) => `<label class="item-row" style="align-items:center;cursor:pointer">
        <span class="info"><strong>${esc(loc(p, 'name'))}</strong><div class="small muted">${esc(loc(p, 'category'))}</div></span>
        <span class="switch"><input type="checkbox" data-pid="${p.id}" ${p.available ? 'checked' : ''}><span></span></span></label>`).join('')}</div>`,
    okText: '', cancelText: t('close'),
    onMount: (form) => form.addEventListener('change', async (e) => {
      const id = e.target.dataset.pid;
      if (!id) return;
      try { await api('PATCH', `/api/kitchen/products/${id}`, { available: e.target.checked }); } catch (err) { toast(err.message, 'error'); e.target.checked = !e.target.checked; }
    }),
  });
};

function tick() {
  document.getElementById('clock').textContent = App.fmtTime(new Date().toISOString());
}

(async () => {
  await App.requireUser('kitchen');
  await App.loadSettings();
  I18N.translatePage();
  drawSound();
  document.title = `${App.restaurantName()} · ${t('kitchen')}`;
  document.getElementById('brand').innerHTML = App.brandHtml(t('kitchen'));
  document.getElementById('logout').onclick = App.logout;
  await load();
  tick();
  setInterval(() => { tick(); render(); }, 30000);

  const socket = App.connectSocket();
  socket.on('kitchen:changed', ({ newItems, stations = [] } = {}) => {
    load();
    if (newItems && (!station || stations.includes(station))) {
      if (soundOn) App.beep(3);
      toast(t('newOrder'), 'alert');
    }
  });
  socket.on('settings:changed', () => App.loadSettings().then(render));
  socket.on('connect', load);
})();
