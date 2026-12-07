/* global App, I18N, t, Decor */
const { api, esc, money, toast, modal } = App;
const loc = I18N.loc;
const main = document.getElementById('main');
let categoriesCache = [];

// ---------------------------------------------------------------- form fields
// `label` is a translation key; `dir` forces the input direction (Arabic fields stay RTL in the English UI).
function fieldHtml(f, value) {
  const v = value ?? f.default ?? '';
  const label = esc(t(f.label || f.name));
  const req = f.required ? 'required' : '';
  const dir = f.dir ? `dir="${f.dir}"` : '';
  const ph = f.placeholder ? `placeholder="${esc(t(f.placeholder))}"` : '';
  switch (f.type) {
    case 'textarea':
      return `<label class="field"><span>${label}</span><textarea name="${f.name}" ${req} ${dir}>${esc(v)}</textarea></label>`;
    case 'select':
      return `<label class="field"><span>${label}</span><select name="${f.name}" ${req}>
        ${(typeof f.options === 'function' ? f.options() : f.options).map(([val, text]) => `<option value="${esc(val)}" ${String(val) === String(v) ? 'selected' : ''}>${esc(text)}</option>`).join('')}
      </select></label>`;
    case 'checkbox':
      return `<label class="check"><input type="checkbox" name="${f.name}" ${v === '' ? (f.default ? 'checked' : '') : (Number(v) ? 'checked' : '')}> ${label}</label>`;
    case 'image':
      return `<div class="field"><span class="small muted" style="font-weight:600">${label}</span>
        <div class="img-field" data-image="${f.name}" ${f.ai ? 'data-ai' : ''}>
          <img class="preview" src="${esc(v)}" alt="" ${v ? '' : 'style="visibility:hidden"'}>
          <input type="hidden" name="${f.name}" value="${esc(v)}">
          <div class="stack" style="flex:1">
            <div class="row wrap">
              <label class="btn sm">📷 ${esc(t('takePhoto'))}<input type="file" accept="image/*" capture="environment" hidden></label>
              <label class="btn sm">${esc(t('chooseImage'))}<input type="file" accept="image/*" hidden></label>
              ${f.ai ? `<button type="button" class="btn sm ai-btn hidden" data-enhance>✨ ${esc(t('improveWithAi'))}</button>` : ''}
              <button type="button" class="btn sm ghost" data-clear>${esc(t('remove'))}</button>
            </div>
            <div class="small muted hidden" data-ai-status></div>
          </div>
        </div></div>`;
    case 'color':
      return `<label class="field"><span>${label}</span><input type="color" name="${f.name}" value="${esc(v)}"></label>`;
    default:
      return `<label class="field"><span>${label}</span><input type="${f.type || 'text'}" name="${f.name}" value="${esc(v)}" ${req} ${dir} ${ph}
        ${f.step ? `step="${f.step}"` : ''} ${f.min !== undefined ? `min="${f.min}"` : ''}></label>`;
  }
}

const fullWidth = (f) => ['textarea', 'image'].includes(f.type) || f.wide;

// ---------------------------------------------------------------- photos
let aiStatus = { configured: false, auto: false };

const readAsDataUrl = (file) => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(reader.result);
  reader.onerror = reject;
  reader.readAsDataURL(file);
});

// Phone cameras produce multi-megabyte photos; shrink them before uploading.
async function shrinkImage(file, max = 1600) {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type) || !window.createImageBitmap) return readAsDataUrl(file);
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
  if (scale === 1 && file.size < 1.5 * 1024 * 1024) return readAsDataUrl(file);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bmp.width * scale);
  canvas.height = Math.round(bmp.height * scale);
  canvas.getContext('2d').drawImage(bmp, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.88);
}

// Sends the uploaded photo to Nano Banana and lets the admin pick the original or the AI version.
async function enhancePhoto(form, box, set) {
  const hidden = box.querySelector('input[type=hidden]');
  const original = hidden.value;
  if (!original) return;
  const statusEl = box.querySelector('[data-ai-status]');
  const btn = box.querySelector('[data-enhance]');
  const field = (n) => (form.elements[n] ? form.elements[n].value : '');
  statusEl.textContent = `✨ ${t('aiWorking')}`;
  statusEl.classList.remove('hidden');
  btn.disabled = true;
  try {
    const { url } = await api('POST', '/api/admin/ai/enhance-image', {
      imageUrl: original, name: field('name'), description: field('description') || field('description_ar'),
    });
    statusEl.classList.add('hidden');
    const choice = await modal({
      title: t('aiCompareTitle'), wide: true,
      body: `<div class="compare">
          <figure><img src="${esc(original)}" alt=""><figcaption>${t('aiOriginal')}</figcaption></figure>
          <figure><img src="${esc(url)}" alt=""><figcaption>✨ ${t('aiVersion')}</figcaption></figure>
        </div>
        <p class="small muted">${t('aiCheckHelp')}</p>
        <button type="button" class="btn sm" data-retry>↻ ${t('aiTryAgain')}</button>`,
      okText: t('aiUseThis'), cancelText: t('aiKeepOriginal'),
      onMount: (m) => { m.querySelector('[data-retry]').onclick = () => { m.parentElement.remove(); enhancePhoto(form, box, set); }; },
    });
    if (choice) { set(url); toast(t('aiApplied'), 'ok'); }
  } catch (err) {
    statusEl.textContent = err.message;
  } finally {
    btn.disabled = false;
  }
}

function wireImageFields(form) {
  form.querySelectorAll('[data-image]').forEach((box) => {
    const hidden = box.querySelector('input[type=hidden]');
    const preview = box.querySelector('.preview');
    const enhanceBtn = box.querySelector('[data-enhance]');
    const set = (url) => {
      hidden.value = url;
      preview.src = url;
      preview.style.visibility = url ? 'visible' : 'hidden';
      if (enhanceBtn) enhanceBtn.classList.toggle('hidden', !url || !aiStatus.configured);
      hidden.dispatchEvent(new Event('input', { bubbles: true }));
    };
    if (enhanceBtn) {
      enhanceBtn.classList.toggle('hidden', !hidden.value || !aiStatus.configured);
      enhanceBtn.onclick = () => enhancePhoto(form, box, set);
    }
    box.querySelector('[data-clear]').onclick = () => set('');
    box.querySelectorAll('input[type=file]').forEach((input) => {
      input.onchange = async (e) => {
        const file = e.target.files[0];
        e.target.value = '';
        if (!file) return;
        try {
          set((await api('POST', '/api/admin/upload', { dataUrl: await shrinkImage(file) })).url);
          if (box.hasAttribute('data-ai') && aiStatus.configured && aiStatus.auto) enhancePhoto(form, box, set);
        } catch (err) { toast(err.message, 'error'); }
      };
    });
  });
}

function readForm(form, fields) {
  const data = {};
  for (const f of fields) {
    const el = form.elements[f.name];
    if (!el) continue;
    data[f.name] = f.type === 'checkbox' ? el.checked : el.value;
  }
  return data;
}

// ---------------------------------------------------------------- generic CRUD pages
const active = (r) => (r.active ? `<span class="badge ok">${t('active')}</span>` : `<span class="badge">${t('hidden')}</span>`);
const thumb = (url) => (url ? `<img class="thumb" src="${esc(url)}" alt="">` : '<div class="thumb"></div>');
// Shows the name in the current language, with the other language underneath when both exist.
const bilingual = (r, field) => {
  const main = loc(r, field);
  const other = I18N.lang === 'ar' ? r[field] : r[`${field}_ar`];
  return `<strong>${esc(main)}</strong>${other && other !== main ? ` <span class="small muted">· ${esc(other)}</span>` : ''}`;
};

const RESOURCES = {
  categories: {
    title: 'navCategories', singular: 'category', endpoint: '/api/admin/categories',
    columns: [
      ['', (r) => thumb(r.image)],
      ['colName', (r) => `${bilingual(r, 'name')}<div class="small muted">${esc(loc(r, 'description'))}</div>`],
      ['preparedAt', (r) => (r.station === 'bar' ? `<span class="badge info">${t('bar')}</span>` : `<span class="badge warn">${t('kitchen')}</span>`)],
      ['navProducts', (r) => r.product_count],
      ['colOrder', (r) => r.sort_order],
      ['colStatus', active],
    ],
    fields: [
      { name: 'name', label: 'nameEn', required: true, dir: 'ltr' },
      { name: 'name_ar', label: 'nameAr', dir: 'rtl' },
      { name: 'description', label: 'descriptionEn', type: 'textarea', dir: 'ltr' },
      { name: 'description_ar', label: 'descriptionAr', type: 'textarea', dir: 'rtl' },
      { name: 'station', label: 'preparedAt', type: 'select', options: () => [['kitchen', t('kitchen')], ['bar', t('barDrinks')]], default: 'kitchen' },
      { name: 'sort_order', label: 'displayOrder', type: 'number', default: 0 },
      { name: 'image', label: 'image', type: 'image' },
      { name: 'active', label: 'showOnMenu', type: 'checkbox', default: true },
    ],
  },
  products: {
    title: 'navProducts', singular: 'product', endpoint: '/api/admin/products',
    filter: true,
    columns: [
      ['', (r) => thumb(r.image)],
      ['colName', (r) => `${bilingual(r, 'name')}<div class="small muted">${esc(loc(r, 'description'))}</div>`],
      ['colCategory', (r) => esc(loc(r, 'category_name'))],
      ['colPrice', (r) => `<span class="num">${money(r.price)}</span>`],
      ['inStock', (r) => `<label class="switch" title="${esc(t('inStock'))}"><input type="checkbox" data-avail="${r.id}" ${r.available ? 'checked' : ''}><span></span></label>`],
      ['colStatus', active],
    ],
    fields: [
      { name: 'name', label: 'nameEn', required: true, dir: 'ltr' },
      { name: 'name_ar', label: 'nameAr', dir: 'rtl' },
      { name: 'category_id', label: 'colCategory', type: 'select', required: true, options: () => categoriesCache.map((c) => [c.id, loc(c, 'name')]) },
      { name: 'price', label: 'colPrice', type: 'number', step: '0.01', min: 0, required: true },
      { name: 'description', label: 'descriptionEn', type: 'textarea', dir: 'ltr' },
      { name: 'description_ar', label: 'descriptionAr', type: 'textarea', dir: 'rtl' },
      { name: 'image', label: 'photo', type: 'image', ai: true },
      { name: 'sort_order', label: 'displayOrder', type: 'number', default: 0 },
      { name: 'available', label: 'inStockLong', type: 'checkbox', default: true },
      { name: 'active', label: 'showOnMenu', type: 'checkbox', default: true },
    ],
  },
  tables: {
    title: 'navTables', singular: 'table', endpoint: '/api/admin/tables',
    extraToolbar: () => `<button class="btn" id="print-qr">🖨️ ${t('printAllQr')}</button>`,
    columns: [
      ['colName', (r) => `<strong>${esc(r.name)}</strong>`],
      ['area', (r) => esc(r.area)],
      ['seats', (r) => r.seats],
      ['colStatus', (r) => statusBadge(r.status)],
      ['qr', (r) => `<button class="btn sm" data-qr="${r.id}">${t('showQr')}</button>`],
    ],
    fields: [
      { name: 'name', label: 'tableName', required: true, placeholder: 'tableNamePh' },
      { name: 'area', label: 'area', default: 'Main hall', placeholder: 'areaPh' },
      { name: 'seats', label: 'seats', type: 'number', min: 1, default: 4 },
      { name: 'sort_order', label: 'displayOrder', type: 'number', default: 0 },
    ],
  },
  notifications: {
    title: 'navNotifications', singular: 'pushMessage', endpoint: '/api/admin/push-messages',
    columns: [
      ['colSendTime', (r) => `<strong class="num">${esc(r.send_time)}</strong>`],
      ['colName', (r) => `${bilingual(r, 'title')}<div class="small muted">${esc(loc(r, 'body'))}</div>`],
      ['lastSent', (r) => esc(r.last_sent_on || t('notYet'))],
      ['colStatus', active],
      ['', (r) => `<button class="btn sm" data-send="${r.id}">${t('sendNow')}</button>`],
    ],
    fields: [
      { name: 'send_time', label: 'sendTime', type: 'time', required: true, default: '10:00' },
      { name: 'title', label: 'pushTitleEn', dir: 'ltr', wide: true },
      { name: 'title_ar', label: 'pushTitleAr', dir: 'rtl', wide: true },
      { name: 'body', label: 'pushBodyEn', type: 'textarea', dir: 'ltr' },
      { name: 'body_ar', label: 'pushBodyAr', type: 'textarea', dir: 'rtl' },
      { name: 'active', label: 'pushActive', type: 'checkbox', default: true },
    ],
  },
  users: {
    title: 'navUsers', singular: 'user', endpoint: '/api/admin/users',
    columns: [
      ['colName', (r) => `<strong>${esc(r.name)}</strong>`],
      ['username', (r) => esc(r.username)],
      ['role', (r) => `<span class="badge ${{ admin: 'primary', waiter: 'info', kitchen: 'warn' }[r.role]}">${esc(t(`role_${r.role}`))}</span>`],
      ['colStatus', (r) => (r.active ? `<span class="badge ok">${t('active')}</span>` : `<span class="badge">${t('disabled')}</span>`)],
      ['colDevices', (r) => String(r.devices || 0)],
    ],
    fields: [
      { name: 'name', label: 'fullName', required: true },
      { name: 'username', label: 'username', required: true, dir: 'ltr' },
      { name: 'role', label: 'role', type: 'select', options: () => [['waiter', t('role_waiter')], ['kitchen', t('role_kitchen')], ['admin', t('role_admin')]], default: 'waiter' },
      { name: 'password', label: 'password', type: 'password' },
      { name: 'active', label: 'accountActive', type: 'checkbox', default: true },
    ],
  },
};

function statusBadge(status) {
  const cls = { available: 'ok', occupied: 'warn', cleaning: 'info' }[status];
  return `<span class="badge ${cls}">${esc(t(`status_${status}`))}</span>`;
}

async function renderResource(key) {
  const R = RESOURCES[key];
  const singular = t(`one_${R.singular}`);
  if (key === 'products') categoriesCache = await api('GET', '/api/admin/categories');
  let rows = await api('GET', R.endpoint);
  main.innerHTML = `
    <div class="page-head"><h1>${esc(t(R.title))}</h1>${R.extraToolbar ? R.extraToolbar() : ''}<button class="btn primary" id="add">+ ${esc(t('addThing', { thing: singular }))}</button></div>
    ${R.filter ? `<div class="toolbar">
      <input id="q" placeholder="${esc(t('search'))}" type="search">
      <select id="cat"><option value="">${esc(t('allCategories'))}</option>${categoriesCache.map((c) => `<option value="${c.id}">${esc(loc(c, 'name'))}</option>`).join('')}</select>
    </div>` : ''}
    <div class="card table-wrap"><table class="data">
      <thead><tr>${R.columns.map(([h]) => `<th>${h ? esc(t(h)) : ''}</th>`).join('')}<th></th></tr></thead>
      <tbody id="rows"></tbody>
    </table></div>`;

  const draw = () => {
    const q = (document.getElementById('q')?.value || '').toLowerCase();
    const cat = document.getElementById('cat')?.value;
    const visible = rows.filter((r) => (!q || `${r.name} ${r.name_ar || ''}`.toLowerCase().includes(q)) && (!cat || String(r.category_id) === cat));
    document.getElementById('rows').innerHTML = visible.length ? visible.map((r) => `
      <tr>${R.columns.map(([, fn]) => `<td>${fn(r)}</td>`).join('')}
        <td class="actions">${key === 'users' && r.devices ? `<button class="btn sm ghost" data-kick="${r.id}">${t('logoutDevices')}</button> ` : ''}<button class="btn sm" data-edit="${r.id}">${t('edit')}</button> <button class="btn sm ghost" data-del="${r.id}">${t('delete')}</button></td>
      </tr>`).join('') : `<tr><td colspan="${R.columns.length + 1}" class="empty">${t('nothingYet')}</td></tr>`;
  };
  const reload = async () => { rows = await api('GET', R.endpoint); draw(); };
  draw();
  document.getElementById('q')?.addEventListener('input', draw);
  document.getElementById('cat')?.addEventListener('change', draw);

  const openForm = (row) => modal({
    title: row ? t('editThing', { thing: singular }) : t('newThing', { thing: singular }),
    body: `<div class="form-grid">${R.fields.map((f) => `<div style="${fullWidth(f) ? 'grid-column:1/-1' : ''}">${fieldHtml(f, row ? row[f.name] : undefined)}</div>`).join('')}</div>
      ${key === 'users' && row ? `<p class="small muted">${t('keepPassword')}</p>` : ''}`,
    onMount: wireImageFields,
    onOk: async (form) => {
      const data = readForm(form, R.fields);
      await api(row ? 'PUT' : 'POST', row ? `${R.endpoint}/${row.id}` : R.endpoint, data);
      toast(row ? t('saved') : t('added'), 'ok');
      await reload();
    },
  });

  document.getElementById('add').onclick = () => {
    if (key === 'products' && !categoriesCache.length) return toast(t('createCategoryFirst'), 'error');
    openForm(null);
  };
  main.onclick = async (e) => {
    const el = e.target.closest('[data-edit],[data-del],[data-kick],[data-send],[data-qr],#print-qr');
    if (!el) return;
    if (el.dataset.edit) openForm(rows.find((r) => String(r.id) === el.dataset.edit));
    if (el.dataset.del) {
      const row = rows.find((r) => String(r.id) === el.dataset.del);
      if (!(await App.confirm(t('deleteThing', { thing: singular }), t('deleteWarn', { name: loc(row, 'name') }), t('delete'), 'danger'))) return;
      try { await api('DELETE', `${R.endpoint}/${row.id}`); toast(t('deleted'), 'ok'); await reload(); } catch (err) { toast(err.message, 'error'); }
    }
    if (el.dataset.kick) {
      const row = rows.find((r) => String(r.id) === el.dataset.kick);
      if (!(await App.confirm(t('logoutDevicesTitle'), t('logoutDevicesWarn', { name: row.name }), t('logoutDevices'), 'danger'))) return;
      try {
        const { devices, self } = await api('POST', `${R.endpoint}/${row.id}/logout-all`);
        if (self) { location.href = '/login'; return; }
        toast(t('loggedOutDevices', { n: devices }), 'ok');
        await reload();
      } catch (err) { toast(err.message, 'error'); }
    }
    if (el.dataset.send) {
      const { subscribers } = await api('GET', '/api/admin/push/stats');
      if (!(await App.confirm(t('pushSendConfirm'), t('pushSendWarn', { n: subscribers }), t('sendNow')))) return;
      try {
        const r = await api('POST', `${R.endpoint}/${el.dataset.send}/send`);
        toast(r.failed ? t('pushSentFailed', r) : t('pushSent', r), r.failed ? 'error' : 'ok');
      } catch (err) { toast(err.message, 'error'); }
    }
    if (el.dataset.qr) showQr(rows.find((r) => String(r.id) === el.dataset.qr), reload);
    if (el.id === 'print-qr') printQrSheet();
  };
  main.onchange = async (e) => {
    const id = e.target.dataset.avail;
    if (!id) return;
    try {
      await api('PUT', `${R.endpoint}/${id}`, { available: e.target.checked });
      toast(e.target.checked ? t('backInStock') : t('markedOut'), 'ok');
      rows.find((r) => String(r.id) === id).available = e.target.checked ? 1 : 0;
    } catch (err) { toast(err.message, 'error'); e.target.checked = !e.target.checked; }
  };
}

async function showQr(table, reload) {
  const { baseUrl } = await api('GET', '/api/admin/server-info');
  const url = `${baseUrl}/m/${table.token}`;
  const result = await modal({
    title: t('qrFor', { table: table.name }),
    body: `<div class="qr-box">
        <img src="/api/admin/tables/${table.id}/qr.svg?${Date.now()}" alt="QR">
        <a href="${esc(url)}" target="_blank" class="small" dir="ltr">${esc(url)}</a>
        <p class="small muted">${esc(t('qrHelp'))}</p>
      </div>`,
    okText: t('newQr'), okClass: '', cancelText: t('close'),
  });
  if (result && await App.confirm(t('replaceQr'), t('replaceQrWarn'), t('replace'), 'danger')) {
    await api('POST', `/api/admin/tables/${table.id}/regenerate-token`);
    toast(t('newQrDone'), 'ok');
    await reload();
  }
}

async function printQrSheet() {
  const tables = await api('GET', '/api/admin/tables-with-urls');
  const s = App.settings;
  const w = window.open('', '_blank');
  // QR cards show both languages so one printed sheet works for every guest.
  w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>QR</title><style>
    body{font-family:"Segoe UI",Tahoma,system-ui,sans-serif;margin:0;padding:16px}
    .grid{display:grid;grid-template-columns:repeat(3,1fr);gap:16px}
    .q{border:2px dashed #bbb;border-radius:12px;padding:16px;text-align:center;page-break-inside:avoid}
    .q img{width:100%;max-width:220px;margin:8px auto;display:block}
    h2{margin:0;font-size:28px} p{margin:4px 0;color:#555}
    @media print{.noprint{display:none}}
  </style></head><body>
  <p class="noprint"><button onclick="print()">${esc(t('print'))}</button></p>
  <div class="grid">${tables.map((tb) => `<div class="q"><p><strong>${esc(s.restaurant_name)}${s.restaurant_name_ar ? ` · ${esc(s.restaurant_name_ar)}` : ''}</strong></p>
    <img src="/api/admin/tables/${tb.id}/qr.svg" alt=""><h2>${esc(tb.name)}</h2><p>Scan to see our menu</p><p dir="rtl">امسح الرمز لعرض القائمة</p></div>`).join('')}</div>
  </body></html>`);
  w.document.close();
}

// ---------------------------------------------------------------- dashboard
function rangeFor(preset) {
  const start = new Date(); start.setHours(0, 0, 0, 0);
  const end = new Date(start); end.setDate(end.getDate() + 1);
  if (preset === 'yesterday') { start.setDate(start.getDate() - 1); end.setDate(end.getDate() - 1); }
  if (preset === '7d') start.setDate(start.getDate() - 6);
  if (preset === '30d') start.setDate(start.getDate() - 29);
  return { from: start.toISOString(), to: end.toISOString() };
}

const PRESETS = ['today', 'yesterday', '7d', '30d'];
const presetChips = (current) => PRESETS.map((k) => `<button class="chip ${k === current ? 'active' : ''}" data-preset="${k}">${esc(t(`range_${k}`))}</button>`).join('');
let dashPreset = 'today';

async function renderDashboard() {
  const { from, to } = rangeFor(dashPreset);
  const r = await api('GET', `/api/admin/reports?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`);
  const s = r.summary;
  const hours = Array(24).fill(0);
  r.closedTimes.forEach((o) => { hours[new Date(o.closed_at).getHours()] += o.total; });
  const first = hours.findIndex((v) => v > 0);
  const last = 23 - [...hours].reverse().findIndex((v) => v > 0);
  const lo = first < 0 ? 10 : Math.min(first, 10);
  const hi = first < 0 ? 23 : Math.max(last, 22);
  const shown = hours.slice(lo, hi + 1);
  const max = Math.max(...shown, 1);
  const list = (rows, cols) => (rows.length ? `<table class="data">${rows.map((x) => `<tr>${cols.map((c) => `<td class="${c.cls || ''}">${c.fn(x)}</td>`).join('')}</tr>`).join('')}</table>` : `<div class="empty">${t('noSalesYet')}</div>`);
  const stat = (label, value, extra = '') => `<div class="card stat"><div class="label">${esc(t(label))}</div><div class="value">${value}</div>${extra}</div>`;

  main.innerHTML = `
    <div class="page-head"><h1>${t('navDashboard')}</h1><div class="chips">${presetChips(dashPreset)}</div></div>
    <div class="stats">
      ${stat('revenue', money(s.revenue))}
      ${stat('paidOrders', s.orders)}
      ${stat('averageBill', money(s.orders ? s.revenue / s.orders : 0))}
      ${stat('guests', s.guests)}
      ${stat('discounts', money(s.discounts))}
      ${stat('cancelledItems', r.cancelledItems.n, `<div class="small muted">${money(r.cancelledItems.value)}</div>`)}
    </div>
    <h2 style="margin-bottom:10px">${t('rightNow')}</h2>
    <div class="stats">
      ${stat('occupiedTables', `${r.live.occupied} / ${r.live.tables}`)}
      ${stat('needCleaning', r.live.cleaning)}
      ${stat('itemsInKitchen', r.live.in_kitchen)}
      ${stat('openBillsValue', money(r.live.open_value))}
    </div>
    <div class="grid-2">
      <div class="card pad"><h3>${t('salesByHour')}</h3>
        <div class="bars" dir="ltr">${shown.map((v, i) => `<div class="bar" style="height:${(v / max) * 100}%" title="${lo + i}:00 · ${money(v)}"></div>`).join('')}</div>
        <div class="bars-labels" dir="ltr">${shown.map((_, i) => `<span>${(lo + i) % 2 === 0 ? lo + i : ''}</span>`).join('')}</div>
      </div>
      <div class="card pad"><h3>${t('bestSellers')}</h3>${list(r.topProducts, [{ fn: (x) => esc(loc(x, 'name')) }, { fn: (x) => `${x.qty}×`, cls: 'right num' }, { fn: (x) => money(x.revenue), cls: 'right num' }])}</div>
      <div class="card pad"><h3>${t('byWaiter')}</h3>${list(r.byWaiter, [{ fn: (x) => esc(x.name || '—') }, { fn: (x) => t('nOrders', { n: x.orders }), cls: 'right muted' }, { fn: (x) => money(x.revenue), cls: 'right num' }])}</div>
      <div class="card pad"><h3>${t('byPayment')}</h3>${list(r.byPayment, [{ fn: (x) => esc(x.method ? t(`pay_${x.method}`) : '—') }, { fn: (x) => t('nOrders', { n: x.orders }), cls: 'right muted' }, { fn: (x) => money(x.revenue), cls: 'right num' }])}</div>
    </div>`;
  main.onclick = (e) => { const p = e.target.dataset.preset; if (p) { dashPreset = p; renderDashboard(); } };
  main.onchange = null;
}

// ---------------------------------------------------------------- orders
let ordersPreset = 'today';
let ordersStatus = '';
const ORDER_BADGE = { open: 'warn', paid: 'ok', cancelled: 'danger' };
const ITEM_BADGE = { pending: '', preparing: 'warn', ready: 'info', served: 'ok', cancelled: 'danger' };

async function renderOrders() {
  const { from, to } = rangeFor(ordersPreset);
  const orders = await api('GET', `/api/admin/orders?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}${ordersStatus ? `&status=${ordersStatus}` : ''}`);
  main.innerHTML = `
    <div class="page-head"><h1>${t('navOrders')}</h1></div>
    <div class="toolbar">
      <div class="chips">${presetChips(ordersPreset)}</div>
      <select id="status"><option value="">${t('allStatuses')}</option>${['open', 'paid', 'cancelled'].map((s) => `<option value="${s}" ${s === ordersStatus ? 'selected' : ''}>${t(`order_${s}`)}</option>`).join('')}</select>
    </div>
    <div class="card table-wrap"><table class="data">
      <thead><tr><th>#</th><th>${t('table')}</th><th>${t('waiter')}</th><th>${t('opened')}</th><th>${t('closed')}</th><th>${t('items')}</th><th>${t('payment')}</th><th class="right">${t('total')}</th><th>${t('colStatus')}</th></tr></thead>
      <tbody>${orders.length ? orders.map((o) => `<tr data-order="${o.id}" style="cursor:pointer">
        <td>${o.id}</td><td><strong>${esc(o.table_name)}</strong></td><td>${esc(o.waiter_name)}</td>
        <td class="small">${App.fmtDateTime(o.opened_at)}</td><td class="small">${App.fmtDateTime(o.closed_at)}</td>
        <td>${o.item_count}</td><td>${o.payment_method ? esc(t(`pay_${o.payment_method}`)) : ''}</td><td class="right num"><strong>${money(o.total)}</strong></td>
        <td><span class="badge ${ORDER_BADGE[o.status]}">${t(`order_${o.status}`)}</span></td>
      </tr>`).join('') : `<tr><td colspan="9" class="empty">${t('noOrders')}</td></tr>`}</tbody>
    </table></div>`;
  main.onclick = async (e) => {
    const p = e.target.dataset.preset;
    if (p) { ordersPreset = p; return renderOrders(); }
    const tr = e.target.closest('[data-order]');
    if (!tr) return;
    const o = await api('GET', `/api/admin/orders/${tr.dataset.order}`);
    const printIt = await modal({
      title: t('orderTitle', { id: o.id, table: o.table_name }),
      body: `<p class="small muted">${esc(t('orderMeta', { waiter: o.waiter_name, guests: o.guests, time: App.fmtDateTime(o.opened_at) }))}</p>
        <table class="data">${o.items.map((i) => `<tr><td>${i.qty}×</td><td>${esc(loc(i, 'name'))}${i.note ? `<div class="small muted">${esc(i.note)}</div>` : ''}</td>
          <td><span class="badge ${ITEM_BADGE[i.status]}">${t(`item_${i.status}`)}</span></td><td class="right num">${money(i.qty * i.price)}</td></tr>`).join('')}</table>
        <div class="right"><div>${t('subtotal')} ${money(o.subtotal)}</div>${o.discount ? `<div>${t('discount')} -${money(o.discount)}</div>` : ''}${o.tax ? `<div>${t('tax')} ${money(o.tax)}</div>` : ''}<h2>${money(o.total)}</h2></div>`,
      okText: t('printReceipt'), okClass: '', cancelText: t('close'),
    });
    if (printIt) App.printReceipt(o);
  };
  main.onchange = (e) => { if (e.target.id === 'status') { ordersStatus = e.target.value; renderOrders(); } };
}

// ---------------------------------------------------------------- themes
const DECORATIONS = ['none', 'snow', 'bats', 'flowers', 'lanterns', 'confetti', 'hearts', 'custom'];
const THEME_FIELDS = [
  { name: 'name', label: 'nameEn', required: true, dir: 'ltr' },
  { name: 'name_ar', label: 'nameAr', dir: 'rtl' },
  { name: 'mode', label: 'theme', type: 'select', default: 'light', options: () => [['light', t('light')], ['dark', t('dark')]] },
  { name: 'decoration', label: 'decoration', type: 'select', default: 'none', options: () => DECORATIONS.map((d) => [d, t(`decor_${d}`)]) },
  { name: 'primary_color', label: 'colorPrimary', type: 'color', default: '#e85d2a' },
  { name: 'accent_color', label: 'colorAccent', type: 'color', default: '#1f9d55' },
  { name: 'bg_color', label: 'colorBg', type: 'color', default: '#f6f5f3' },
  { name: 'surface_color', label: 'colorSurface', type: 'color', default: '#ffffff' },
  { name: 'decoration_emojis', label: 'customEmojis', placeholder: 'customEmojisPh', wide: true },
  { name: 'banner_text', label: 'bannerEn', dir: 'ltr', placeholder: 'bannerPh' },
  { name: 'banner_text_ar', label: 'bannerAr', dir: 'rtl' },
  { name: 'start_date', label: 'startDate', type: 'date' },
  { name: 'end_date', label: 'endDate', type: 'date' },
  { name: 'repeat_yearly', label: 'repeatYearly', type: 'checkbox', default: true },
  { name: 'hero_image', label: 'heroImage', type: 'image' },
];

function decorEmojis(th) {
  if (th.decoration === 'custom') return th.decoration_emojis || '';
  return (Decor.PRESETS[th.decoration]?.emojis || []).slice(0, 3).join(' ');
}

// A small "phone menu" painted with the theme's own colours.
function themePreview(th) {
  const banner = loc(th, 'banner_text');
  const img = th.hero_image ? `;background-image:linear-gradient(rgba(0,0,0,.25),rgba(0,0,0,.45)),url('${esc(th.hero_image)}')` : '';
  return `<div class="theme-preview" style="${App.styleOf(App.themeVars(th))}${img}">
    <span class="tp-emojis">${esc(decorEmojis(th))}</span>
    <div class="tp-title" style="${th.hero_image ? 'color:#fff' : ''}">${esc(App.restaurantName())}</div>
    ${banner ? `<span class="tp-banner">${esc(banner)}</span>` : ''}
    <div class="tp-dish"><span>${esc(t('previewDish'))}</span><b>${money(9.5)}</b></div>
    <span class="tp-btn">🙋 ${esc(t('callWaiter'))}</span>
  </div>`;
}

function fmtRange(th) {
  if (!th.start_date || !th.end_date) return t('noDates');
  const opts = th.repeat_yearly ? { month: 'short', day: 'numeric' } : { dateStyle: 'medium' };
  const f = (d) => new Date(`${d}T12:00:00`).toLocaleDateString(I18N.locale(), opts);
  return `${f(th.start_date)} – ${f(th.end_date)}${th.repeat_yearly ? ` · ${t('everyYear')}` : ''}`;
}

// A phone-sized frame showing the real customer menu. With `preview`, the theme editor drives it.
const phoneFrameHtml = (preview) => `<div class="phone-frame"><iframe src="/menu${preview ? '?preview=1' : ''}" title="${esc(t('menuPreview'))}"></iframe></div>`;

function showLiveMenu() {
  return modal({ title: t('liveMenu'), body: `<p class="small muted" style="margin-top:0">${esc(t('liveMenuHelp'))}</p>${phoneFrameHtml(false)}`, okText: '', cancelText: t('close') });
}

function openThemeForm(row, { copy = false } = {}) {
  const start = row ? { ...row, ...(copy ? { name: `${row.name} (${t('copy')})`, name_ar: row.name_ar ? `${row.name_ar} (${t('copy')})` : '' } : {}) } : null;
  return modal({
    title: row && !copy ? t('editThing', { thing: t('one_theme') }) : t('newThing', { thing: t('one_theme') }),
    wide: true,
    body: `<div class="theme-editor"><div>
      <div id="theme-live"></div>
      <div class="form-grid">${THEME_FIELDS.map((f) => `<div style="${fullWidth(f) ? 'grid-column:1/-1' : ''}">${fieldHtml(f, start ? start[f.name] : undefined)}</div>`).join('')}</div>
      <p class="small muted">${esc(t('themeDatesHelp'))}</p></div>
      <aside class="theme-phone"><div class="small muted">${esc(t('menuPreviewHelp'))}</div>${phoneFrameHtml(true)}</aside></div>`,
    onMount: (form) => {
      wireImageFields(form);
      form.classList.add('modal-xl');
      const live = form.querySelector('#theme-live');
      const frame = form.querySelector('.phone-frame iframe');
      // The phone preview gets the unsaved theme; a short delay keeps colour dragging smooth.
      let timer = null;
      const sendToPhone = () => frame.contentWindow && frame.contentWindow.postMessage({ type: 'previewTheme', theme: readForm(form, THEME_FIELDS) }, location.origin);
      const onReady = (e) => { if (e.source === frame.contentWindow && e.data && e.data.type === 'previewReady') sendToPhone(); };
      window.addEventListener('message', onReady);
      // The modal removes the form when it closes; stop listening then.
      new MutationObserver((_, obs) => { if (!form.isConnected) { window.removeEventListener('message', onReady); obs.disconnect(); } })
        .observe(document.body, { childList: true });
      const draw = () => {
        const v = readForm(form, THEME_FIELDS);
        live.innerHTML = themePreview(v);
        form.elements.decoration_emojis.closest('div').style.display = v.decoration === 'custom' ? '' : 'none';
        clearTimeout(timer);
        timer = setTimeout(sendToPhone, 150);
      };
      form.addEventListener('input', draw);
      form.addEventListener('change', draw);
      draw();
    },
    onOk: async (form) => {
      const data = readForm(form, THEME_FIELDS);
      await api(row && !copy ? 'PUT' : 'POST', row && !copy ? `/api/admin/themes/${row.id}` : '/api/admin/themes', data);
      toast(t('saved'), 'ok');
    },
  });
}

async function renderThemes() {
  const [list, st] = await Promise.all([api('GET', '/api/admin/themes'), api('GET', '/api/admin/theme-state')]);
  main.innerHTML = `
    <div class="page-head"><h1>${t('navThemes')}</h1><button class="btn" id="live-menu">📱 ${t('liveMenu')}</button><button class="btn primary" id="add-theme">+ ${t('addThing', { thing: t('one_theme') })}</button></div>
    <div class="card pad" style="margin-bottom:16px">
      <label class="check"><input type="checkbox" id="theme-auto" ${st.auto ? 'checked' : ''}> ${t('themeAuto')}</label>
      <p class="small muted" style="margin:6px 0 0">${esc(t('themeAutoHelp'))}</p>
    </div>
    <div class="theme-grid">${list.map((th) => `
      <div class="card theme-card ${th.id === st.activeId ? 'is-active' : ''}">
        ${themePreview(th)}
        <div class="tc-body">
          <div class="row wrap"><strong style="flex:1">${esc(loc(th, 'name'))}</strong>
            ${th.id === st.activeId ? `<span class="badge ok">✓ ${t('showingNow')}</span>` : ''}
            ${th.id === st.baseId ? `<span class="badge">${t('baseTheme')}</span>` : ''}</div>
          <div class="small muted">📅 ${esc(fmtRange(th))}</div>
          <div class="tc-actions">
            ${th.id !== st.baseId ? `<button class="btn sm primary" data-activate="${th.id}">${t('useTheme')}</button>` : ''}
            <button class="btn sm" data-edit-theme="${th.id}">${t('edit')}</button>
            <button class="btn sm" data-copy-theme="${th.id}">${t('duplicate')}</button>
            <button class="btn sm ghost" data-del-theme="${th.id}">${t('delete')}</button>
          </div>
        </div>
      </div>`).join('')}</div>`;

  const byId = (id) => list.find((th) => String(th.id) === String(id));
  document.getElementById('add-theme').onclick = async () => { if (await openThemeForm(null)) renderThemes(); };
  document.getElementById('live-menu').onclick = showLiveMenu;
  document.getElementById('theme-auto').onchange = async (e) => {
    try { await api('PUT', '/api/admin/theme-auto', { auto: e.target.checked }); await App.loadSettings(); renderThemes(); } catch (err) { toast(err.message, 'error'); }
  };
  main.onclick = async (e) => {
    const el = e.target.closest('[data-activate],[data-edit-theme],[data-copy-theme],[data-del-theme]');
    if (!el) return;
    try {
      if (el.dataset.activate) {
        await api('POST', `/api/admin/themes/${el.dataset.activate}/activate`);
        const now = await api('GET', '/api/admin/theme-state');
        toast(now.activeId === Number(el.dataset.activate) ? t('themeActivated') : t('holidayOverrides'), now.activeId === Number(el.dataset.activate) ? 'ok' : 'alert');
      }
      if (el.dataset.editTheme && !(await openThemeForm(byId(el.dataset.editTheme)))) return;
      if (el.dataset.copyTheme && !(await openThemeForm(byId(el.dataset.copyTheme), { copy: true }))) return;
      if (el.dataset.delTheme) {
        const th = byId(el.dataset.delTheme);
        if (!(await App.confirm(t('deleteThing', { thing: t('one_theme') }), t('deleteWarn', { name: loc(th, 'name') }), t('delete'), 'danger'))) return;
        await api('DELETE', `/api/admin/themes/${th.id}`);
        toast(t('deleted'), 'ok');
      }
      await App.loadSettings();
      renderThemes();
    } catch (err) { toast(err.message, 'error'); }
  };
  main.onchange = null;
}

// ---------------------------------------------------------------- settings
const SETTINGS_FIELDS = [
  { name: 'restaurant_name', label: 'restaurantNameEn', required: true, dir: 'ltr' },
  { name: 'restaurant_name_ar', label: 'restaurantNameAr', dir: 'rtl' },
  { name: 'tagline', label: 'taglineEn', dir: 'ltr' },
  { name: 'tagline_ar', label: 'taglineAr', dir: 'rtl' },
  { name: 'menu_welcome', label: 'welcomeEn', type: 'textarea', dir: 'ltr' },
  { name: 'menu_welcome_ar', label: 'welcomeAr', type: 'textarea', dir: 'rtl' },
  { name: 'logo', label: 'logo', type: 'image' },
  { name: 'default_language', label: 'defaultLanguage', type: 'select', options: () => [['en', 'English'], ['ar', 'العربية']] },
  { name: 'currency', label: 'currency', placeholder: 'currencyPh' },
  { name: 'tax_rate', label: 'taxRate', type: 'number', step: '0.01', min: 0 },
  { name: 'public_base_url', label: 'publicAddress', placeholder: 'publicAddressPh', dir: 'ltr', wide: true },
];

const aiFields = (s) => [
  { name: 'gemini_api_key', label: 'geminiKey', type: 'password', dir: 'ltr', wide: true, placeholder: s.gemini_api_key_set ? 'geminiKeySaved' : 'geminiKeyPh' },
  { name: 'ai_image_model', label: 'aiModel', type: 'select', options: () => s.ai.models },
  { name: 'ai_auto_enhance', label: 'aiAuto', type: 'checkbox' },
  { name: 'ai_style_prompt', label: 'aiStyle', type: 'textarea', placeholder: 'aiStylePh' },
];

const AI_MODELS = [['gemini-nano-banana-2.1', 'Nano Banana 2.1'], ['gemini-3.1-flash-lite-image', 'Nano Banana 2 Lite'], ['gemini-3-pro-image', 'Nano Banana Pro']];

async function renderSettings() {
  const [s, info] = await Promise.all([api('GET', '/api/admin/settings'), api('GET', '/api/admin/server-info')]);
  // A server started before the AI feature existed sends no `ai` block; keep the page usable.
  const outdated = !s.ai;
  s.ai = { configured: false, fromEnv: false, models: AI_MODELS, ...s.ai };
  const AI_FIELDS = aiFields(s);
  const keyState = s.ai.fromEnv ? t('geminiKeyEnv') : s.gemini_api_key_set ? t('geminiKeyIsSet') : t('geminiKeyMissing');
  main.innerHTML = `
    <div class="page-head"><h1>${t('navSettings')}</h1></div>
    ${outdated ? `<div class="card pad" style="max-width:820px;margin-bottom:12px;border-color:var(--warn);background:var(--warn-bg)">⚠ ${esc(t('serverOutdated'))}</div>` : ''}
    <form id="settings-form" class="stack" style="max-width:820px">
      <div class="card pad">
        <div class="form-grid">${SETTINGS_FIELDS.map((f) => `<div style="${fullWidth(f) ? 'grid-column:1/-1' : ''}">${fieldHtml(f, s[f.name])}</div>`).join('')}</div>
        <p class="small muted">${esc(t('defaultLanguageHelp'))}</p>
        <p class="small muted">${t('qrPointsTo', { url: `<strong dir="ltr">${esc(info.baseUrl)}</strong>`, ips: `<span dir="ltr">${info.lanAddresses.map(esc).join(', ') || '—'}</span>` })}</p>
      </div>
      <div class="card pad">
        <h2 style="margin-bottom:6px">✨ ${t('aiTitle')}</h2>
        <p class="small muted" style="margin-top:0">${t('aiIntro')}</p>
        <p class="small"><span class="badge ${s.ai.configured ? 'ok' : 'warn'}">${esc(keyState)}</span></p>
        <div class="form-grid">${AI_FIELDS.map((f) => `<div style="${fullWidth(f) ? 'grid-column:1/-1' : ''}">${fieldHtml(f, s[f.name])}</div>`).join('')}</div>
        ${s.gemini_api_key_set ? `<label class="check" style="margin-top:12px"><input type="checkbox" name="gemini_api_key_clear"> ${t('geminiKeyRemove')}</label>` : ''}
        <p class="small muted">${t('aiPrivacy')}</p>
      </div>
      <div class="row" style="justify-content:flex-end"><button class="btn primary" type="submit">${t('saveSettings')}</button></div>
    </form>`;
  const form = document.getElementById('settings-form');
  wireImageFields(form);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const data = { ...readForm(form, SETTINGS_FIELDS), ...readForm(form, AI_FIELDS) };
      data.ai_auto_enhance = data.ai_auto_enhance ? '1' : '0';
      data.gemini_api_key_clear = Boolean(form.elements.gemini_api_key_clear && form.elements.gemini_api_key_clear.checked);
      const saved = await api('PUT', '/api/admin/settings', data);
      if (saved.ai) aiStatus = saved.ai;
      await App.loadSettings();
      renderSettings();
      document.getElementById('brand').innerHTML = App.brandHtml(t('admin'));
      toast(t('settingsSaved'), 'ok');
    } catch (err) { toast(err.message, 'error'); }
  });
  main.onclick = null;
  main.onchange = null;
}

// ---------------------------------------------------------------- router
const PAGES = {
  dashboard: renderDashboard,
  orders: renderOrders,
  tables: () => renderResource('tables'),
  categories: () => renderResource('categories'),
  products: () => renderResource('products'),
  users: () => renderResource('users'),
  notifications: async () => {
    await renderResource('notifications');
    const { subscribers } = await api('GET', '/api/admin/push/stats');
    main.querySelector('.page-head').insertAdjacentHTML('afterend',
      `<div class="card pad" style="margin-bottom:14px"><strong>🔔 ${esc(t('pushSubscribers', { n: subscribers }))}</strong><div class="small muted">${esc(t('pushHelp'))}</div></div>`);
  },
  themes: renderThemes,
  settings: renderSettings,
};

async function go() {
  const page = PAGES[location.hash.slice(1)] ? location.hash.slice(1) : 'dashboard';
  document.querySelectorAll('[data-page]').forEach((a) => a.classList.toggle('active', a.dataset.page === page));
  main.onclick = null;
  main.onchange = null;
  try { await PAGES[page](); } catch (err) { main.innerHTML = `<div class="empty">${esc(err.message)}</div>`; }
}

(async () => {
  await App.requireUser('admin');
  await App.loadSettings();
  aiStatus = await api('GET', '/api/admin/ai/status').catch(() => aiStatus);
  I18N.translatePage();
  document.title = `${App.restaurantName()} · ${t('admin')}`;
  document.getElementById('brand').innerHTML = App.brandHtml(t('admin'));
  document.querySelectorAll('[data-page]').forEach((a) => { a.href = `#${a.dataset.page}`; });
  document.getElementById('logout').onclick = App.logout;
  window.addEventListener('hashchange', go);
  go();

  // Keep the dashboard live while it is open.
  const socket = App.connectSocket();
  let timer = null;
  const refreshDash = () => {
    if ((location.hash.slice(1) || 'dashboard') !== 'dashboard' || document.querySelector('.modal-backdrop')) return;
    clearTimeout(timer); timer = setTimeout(renderDashboard, 400);
  };
  ['tables:changed', 'kitchen:changed'].forEach((ev) => socket.on(ev, refreshDash));
})();
