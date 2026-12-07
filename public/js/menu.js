/* global App, I18N, t, Decor */
const { api, esc, money, toast } = App;
const loc = I18N.loc;
// /m/<token> is a table's menu; /menu (opened from a notification) is browse-only.
const token = location.pathname.startsWith('/m/') ? location.pathname.split('/').pop() : null;
const page = document.getElementById('page');
const fab = document.getElementById('fab');

let menu = { categories: [], products: [] };
let info = null; // { table, order, openCalls }
let search = '';
let pushOffer = false; // show the "get notifications?" card
// /menu?preview=1 runs inside the admin theme editor, which sends unsaved themes to show.
const previewMode = !token && new URLSearchParams(location.search).has('preview');

function showPreviewTheme(theme) {
  App.applyTheme({ ...App.settings, theme });
  renderPage();
  Decor.start(theme);
}

// Notifications need a secure page and a browser with push support (on iPhone: menu added to the home screen).
const pushSupported = () => window.isSecureContext && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const PUSH_DISMISSED = 'pushDismissed';
const readFlag = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const writeFlag = (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } };

const urlKey = (b64) => {
  const s = atob((b64 + '='.repeat((4 - (b64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
};

async function subscribePush() {
  const reg = await navigator.serviceWorker.register('/sw.js');
  await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    const { publicKey } = await api('GET', '/api/public/push/key');
    sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlKey(publicKey) });
  }
  await api('POST', '/api/public/push/subscribe', { subscription: sub.toJSON(), lang: I18N.lang });
}

async function setupPush() {
  if (!pushSupported()) return;
  if (Notification.permission === 'granted') {
    // Already allowed: keep the server's copy (and language) up to date.
    subscribePush().catch(() => {});
  } else if (Notification.permission === 'default' && !readFlag(PUSH_DISMISSED)) {
    pushOffer = true;
    renderPage();
  }
}

const STATUS_BADGE = { pending: '', preparing: 'warn', ready: 'info', served: 'ok' };

function renderPage() {
  const s = App.settings;
  const q = search.trim().toLowerCase();
  const match = (p) => !q || [p.name, p.name_ar, p.description, p.description_ar].some((v) => (v || '').toLowerCase().includes(q));
  const sections = menu.categories
    .map((c) => ({ ...c, products: menu.products.filter((p) => p.category_id === c.id && match(p)) }))
    .filter((c) => c.products.length);
  const name = App.restaurantName();
  const tagline = loc(s, 'tagline');
  const welcome = loc(s, 'menu_welcome');
  document.title = `${name} · ${t('menu')}`;

  const theme = s.theme || {};
  const banner = loc(theme, 'banner_text');
  const heroStyle = theme.hero_image
    ? `style="background-image:linear-gradient(rgba(0,0,0,.35),rgba(0,0,0,.55)),url('${esc(theme.hero_image)}')"` : '';
  page.innerHTML = `
    <header class="hero ${theme.hero_image ? 'has-image' : ''}" ${heroStyle}>
      <div style="text-align:end;margin:-14px -4px 4px">${I18N.toggleHtml()}</div>
      ${s.logo ? `<img class="logo" src="${esc(s.logo)}" alt="">` : `<div class="logo-dot">${esc(name[0])}</div>`}
      <h1>${esc(name)}</h1>
      ${tagline ? `<div class="tag">${esc(tagline)}</div>` : ''}
      ${banner ? `<div><span class="festive-banner">${esc(banner)}</span></div>` : ''}
      ${info.table ? `<div class="table-pill">📍 ${esc(t('tableN', { table: info.table.name }))}</div>` : ''}
    </header>
    ${welcome ? `<div class="card welcome">${esc(welcome)}</div>` : ''}
    ${pushOffer ? `<div class="card welcome push-offer"><div>🔔 ${esc(t('pushAsk'))}</div>
      <div class="row wrap" style="justify-content:center;margin-top:10px"><button class="btn primary sm" data-push="yes">${esc(t('pushYes'))}</button><button class="btn sm ghost" data-push="no">${esc(t('pushNo'))}</button></div></div>` : ''}
    <nav class="menu-nav">
      <input type="search" id="search" placeholder="${esc(t('searchTheMenu'))}" value="${esc(search)}">
      <div class="chips">${sections.map((c) => `<button class="chip" data-jump="${c.id}">${esc(loc(c, 'name'))}</button>`).join('')}</div>
    </nav>
    ${sections.map((c) => `
      <section class="menu-section" id="cat-${c.id}">
        ${c.image ? `<img class="cat-banner" src="${esc(c.image)}" alt="">` : ''}
        <h2>${esc(loc(c, 'name'))}</h2>
        ${loc(c, 'description') ? `<div class="cat-desc">${esc(loc(c, 'description'))}</div>` : ''}
        ${c.products.map((p) => `
          <div class="dish">
            <div class="d-info">
              <div class="d-name">${esc(loc(p, 'name'))}</div>
              ${loc(p, 'description') ? `<div class="d-desc">${esc(loc(p, 'description'))}</div>` : ''}
              <div class="d-price">${money(p.price)}</div>
            </div>
            ${p.image ? `<img src="${esc(p.image)}" alt="${esc(loc(p, 'name'))}" loading="lazy" data-zoom="${esc(p.image)}">` : ''}
          </div>`).join('')}
      </section>`).join('') || `<div class="empty">${t('noMatch')}</div>`}`;

  const input = document.getElementById('search');
  input.oninput = () => {
    const pos = input.selectionStart;
    search = input.value;
    renderPage();
    const again = document.getElementById('search');
    again.focus();
    again.setSelectionRange(pos, pos);
  };
  renderFab();
}

function renderFab() {
  if (!token) return fab.classList.add('hidden');
  const calls = info.openCalls || [];
  const items = info.order ? info.order.items : [];
  fab.classList.remove('hidden');
  fab.innerHTML = `
    ${items.length ? `<button class="btn" data-order>🧾 ${esc(t('myOrder', { n: items.reduce((n, i) => n + i.qty, 0) }))}</button>` : ''}
    <button class="btn ${calls.includes('waiter') ? 'sent' : 'primary'}" data-call="waiter">${calls.includes('waiter') ? `✓ ${t('waiterComing')}` : `🙋 ${t('callWaiter')}`}</button>
    ${info.order ? `<button class="btn ${calls.includes('bill') ? 'sent' : ''}" data-call="bill">${calls.includes('bill') ? `✓ ${t('billRequested')}` : `💳 ${t('bill')}`}</button>` : ''}`;
}

function showOrder() {
  const o = info.order;
  App.modal({
    title: t('yourOrder', { table: info.table.name }),
    body: `<div class="card">${o.items.map((i) => `<div class="item-row">
        <div class="qty">${i.qty}×</div><div class="info"><strong>${esc(loc(i, 'name'))}</strong>${i.note ? `<div class="note">${esc(i.note)}</div>` : ''}
        <div class="small muted">${money(i.qty * i.price)}</div></div><span class="badge ${STATUS_BADGE[i.status] ?? ''}">${esc(t(`cust_${i.status}`))}</span></div>`).join('')}
      <div class="totals" style="border-top:1px solid var(--border)">
        <div class="row"><span class="muted">${t('subtotal')}</span><span>${money(o.subtotal)}</span></div>
        ${o.discount ? `<div class="row"><span class="muted">${t('discount')}</span><span>-${money(o.discount)}</span></div>` : ''}
        ${o.tax ? `<div class="row"><span class="muted">${t('tax')}</span><span>${money(o.tax)}</span></div>` : ''}
        <div class="row grand"><span>${t('total')}</span><span>${money(o.total)}</span></div></div></div>
      <p class="small muted">${t('orderMore')}</p>`,
    okText: '', cancelText: t('close'),
  });
}

fab.addEventListener('click', async (e) => {
  if (e.target.closest('[data-order]')) return showOrder();
  const b = e.target.closest('[data-call]');
  if (!b || b.classList.contains('sent')) return;
  try {
    await api('POST', `/api/public/table/${token}/call`, { kind: b.dataset.call });
    toast(b.dataset.call === 'bill' ? t('billComing') : t('waiterNotified'), 'ok');
    await loadTable();
  } catch (err) { toast(err.message, 'error'); }
});

page.addEventListener('click', async (e) => {
  const p = e.target.closest('[data-push]');
  if (p) {
    pushOffer = false;
    renderPage();
    if (p.dataset.push === 'no') return writeFlag(PUSH_DISMISSED, '1');
    try {
      if ((await Notification.requestPermission()) !== 'granted') return writeFlag(PUSH_DISMISSED, '1');
      await subscribePush();
      toast(t('pushOn'), 'ok');
    } catch (err) { toast(err.message || t('pushFailed'), 'error'); }
    return;
  }
  const j = e.target.closest('[data-jump]');
  if (j) document.getElementById(`cat-${j.dataset.jump}`).scrollIntoView({ behavior: 'smooth' });
  const z = e.target.closest('[data-zoom]');
  if (z) App.modal({ title: z.alt, body: `<img class="zoom-img" src="${esc(z.dataset.zoom)}" alt="">`, okText: '', cancelText: t('close') });
});

async function loadTable() {
  if (!token) return;
  info = await api('GET', `/api/public/table/${token}`);
  renderFab();
}

(async () => {
  try {
    // Guests whose phone is in Arabic get Arabic first; otherwise the restaurant's default.
    const phoneArabic = (navigator.language || '').toLowerCase().startsWith('ar');
    await App.loadSettings({ defaultLang: phoneArabic ? 'ar' : undefined });
    [menu, info] = await Promise.all([
      api('GET', '/api/public/menu'),
      token ? api('GET', `/api/public/table/${token}`) : { table: null, order: null, openCalls: [] },
    ]);
  } catch (err) {
    page.innerHTML = `<div class="empty"><h2>😕</h2><p>${esc(err.message)}</p></div>`;
    return;
  }
  I18N.onChange = renderPage; // switch language without reloading the page
  renderPage();
  Decor.start(App.settings.theme);
  if (previewMode) {
    window.addEventListener('message', (e) => {
      if (e.origin === location.origin && e.source === window.parent && e.data && e.data.type === 'previewTheme') showPreviewTheme(e.data.theme);
    });
    window.parent.postMessage({ type: 'previewReady' }, location.origin);
    return;
  }
  setupPush();

  const socket = App.connectSocket(token ? { auth: { tableToken: token } } : undefined);
  socket.on('table:changed', loadTable);
  socket.on('calls:changed', loadTable);
  socket.on('menu:changed', async () => { menu = await api('GET', '/api/public/menu'); renderPage(); });
  socket.on('settings:changed', async () => { await App.loadSettings(); renderPage(); Decor.start(App.settings.theme); });
})();
