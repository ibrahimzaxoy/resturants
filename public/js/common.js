/* global I18N, t */
// Small helpers shared by every screen.
const App = (() => {
  let settings = {};

  async function api(method, url, body) {
    const headers = { 'X-Lang': I18N.lang };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const res = await fetch(url, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      credentials: 'same-origin',
    });
    let data = null;
    try { data = await res.json(); } catch { /* empty body */ }
    if (res.status === 401 && !url.startsWith('/api/auth/login') && !url.startsWith('/api/public')) {
      location.href = `/login?next=${encodeURIComponent(location.pathname)}`;
      throw new Error(t('pleaseLogIn'));
    }
    if (res.status === 403 && data && data.code === 'mustChangePassword') {
      location.href = `/login?next=${encodeURIComponent(location.pathname)}`;
      throw new Error(data.error);
    }
    if (!res.ok) {
      const err = new Error((data && data.error) || t('requestFailed', { status: res.status }));
      err.status = res.status;
      err.code = data && data.code;
      throw err;
    }
    return data;
  }

  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function money(n) {
    const v = (Number(n) || 0).toFixed(2);
    const cur = settings.currency || '';
    return cur.length > 1 ? `${v} ${cur}` : `${cur}${v}`;
  }

  function minutesSince(iso) {
    return Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 60000));
  }

  function timeAgo(iso) {
    const m = minutesSince(iso);
    if (m < 1) return t('justNow');
    if (m < 60) return t('minutes', { n: m });
    return t('hoursMinutes', { h: Math.floor(m / 60), m: m % 60 });
  }

  function fmtDateTime(iso) {
    if (!iso) return '';
    return new Date(iso).toLocaleString(I18N.locale(), { dateStyle: 'short', timeStyle: 'short' });
  }

  function fmtTime(iso) {
    return new Date(iso).toLocaleTimeString(I18N.locale(), { hour: '2-digit', minute: '2-digit' });
  }

  function toast(message, type = '') {
    let box = document.getElementById('toasts');
    if (!box) { box = document.createElement('div'); box.id = 'toasts'; document.body.appendChild(box); }
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.textContent = message;
    box.appendChild(el);
    setTimeout(() => el.remove(), type === 'alert' ? 7000 : 3500);
  }

  // Readable text colour on top of the brand colour.
  function inkFor(hex) {
    const m = /^#?([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i.exec(hex || '');
    if (!m) return '#fff';
    const [r, g, b] = m.slice(1).map((x) => parseInt(x, 16));
    return (0.299 * r + 0.587 * g + 0.114 * b) > 170 ? '#1d1b19' : '#fff';
  }

  // CSS variables for a theme row; also used by the admin previews, scoped to one element.
  function themeVars(th) {
    const dark = th.mode === 'dark';
    const text = dark ? '#f2efeb' : '#1d1b19';
    return {
      '--primary': th.primary_color,
      '--primary-ink': inkFor(th.primary_color),
      '--accent': th.accent_color || th.primary_color,
      '--accent-ink': inkFor(th.accent_color || th.primary_color),
      '--bg': th.bg_color,
      '--surface': th.surface_color,
      '--surface-2': `color-mix(in srgb, ${th.surface_color} 88%, ${text})`,
      '--border': `color-mix(in srgb, ${th.surface_color} 84%, ${text})`,
      '--text': text,
      '--muted': dark ? '#a39d96' : '#6f6a64',
    };
  }

  const styleOf = (vars) => Object.entries(vars).map(([k, v]) => `${k}:${v}`).join(';');

  function applyTheme(s) {
    settings = s;
    const root = document.documentElement;
    // Older servers send only primary_color/theme_mode.
    const th = s.theme || {
      mode: s.theme_mode, primary_color: s.primary_color || '#e85d2a',
      bg_color: s.theme_mode === 'dark' ? '#141312' : '#f6f5f3', surface_color: s.theme_mode === 'dark' ? '#1e1c1a' : '#ffffff',
    };
    Object.entries(themeVars(th)).forEach(([k, v]) => root.style.setProperty(k, v));
    root.dataset.theme = th.mode === 'dark' ? 'dark' : 'light';
    const meta = document.querySelector('meta[name=theme-color]');
    if (meta) meta.content = th.surface_color;
  }

  async function loadSettings({ defaultLang } = {}) {
    applyTheme(await api('GET', '/api/public/settings'));
    I18N.setDefault(defaultLang || settings.default_language);
    return settings;
  }

  const restaurantName = () => I18N.loc(settings, 'restaurant_name') || t('restaurant');

  function brandHtml(suffix = '') {
    const name = restaurantName();
    const logo = settings.logo
      ? `<img src="${esc(settings.logo)}" alt="">`
      : `<span class="dot">${esc(name[0])}</span>`;
    return `<div class="brand">${logo}<span>${esc(name)}${suffix ? ` <span class="muted small">· ${esc(suffix)}</span>` : ''}</span></div>`;
  }

  async function requireUser(...roles) {
    const { user } = await api('GET', '/api/auth/me');
    if (user.mustChangePassword) {
      location.href = `/login?next=${encodeURIComponent(location.pathname)}`;
      throw new Error('Must change password');
    }
    if (user.role !== 'admin' && !roles.includes(user.role)) {
      location.href = '/login';
      throw new Error('Wrong role');
    }
    return user;
  }

  async function logout() {
    await api('POST', '/api/auth/logout');
    location.href = '/login';
  }

  // Short beep, used for kitchen / waiter alerts. Browsers only allow audio after a user tap.
  let audioCtx = null;
  function beep(times = 1) {
    try {
      audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
      for (let i = 0; i < times; i++) {
        const at = audioCtx.currentTime + i * 0.28;
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.frequency.value = 880;
        gain.gain.setValueAtTime(0.0001, at);
        gain.gain.exponentialRampToValueAtTime(0.3, at + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.22);
        osc.connect(gain).connect(audioCtx.destination);
        osc.start(at);
        osc.stop(at + 0.25);
      }
    } catch { /* audio not available */ }
  }
  document.addEventListener('pointerdown', () => { if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume(); }, { passive: true });

  // Promise-based modal. `body` is HTML; `onMount(el)` can wire up custom inputs.
  function modal({ title, body, okText = t('save'), cancelText = t('cancel'), okClass = 'primary', onOk, onMount, wide = false }) {
    return new Promise((resolve) => {
      const back = document.createElement('div');
      back.className = 'modal-backdrop';
      back.innerHTML = `
        <form class="modal" style="${wide ? 'max-width:760px' : ''}">
          <h2>${esc(title)}</h2>
          <div class="stack">${body}</div>
          <div class="actions">
            ${cancelText ? `<button type="button" class="btn" data-cancel>${esc(cancelText)}</button>` : ''}
            ${okText ? `<button type="submit" class="btn ${okClass}">${esc(okText)}</button>` : ''}
          </div>
        </form>`;
      const form = back.querySelector('form');
      const close = (value) => { back.remove(); resolve(value); };
      back.addEventListener('click', (e) => { if (e.target === back) close(null); });
      const cancel = back.querySelector('[data-cancel]');
      if (cancel) cancel.onclick = () => close(null);
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const btn = form.querySelector('button[type=submit]');
        try {
          if (btn) btn.disabled = true;
          const result = onOk ? await onOk(form) : true;
          if (result !== false) close(result ?? true);
        } catch (err) {
          toast(err.message, 'error');
        } finally {
          if (btn) btn.disabled = false;
        }
      });
      document.body.appendChild(back);
      if (onMount) onMount(form);
      const first = form.querySelector('input:not([type=hidden]):not([type=checkbox]), select, textarea');
      if (first) first.focus();
    });
  }

  const confirm = (title, message, okText = t('confirm'), okClass = 'primary') =>
    modal({ title, body: `<p>${esc(message)}</p>`, okText, okClass });

  function printReceipt(o) {
    const line = (l, r, style = '') => `<div style="display:flex;justify-content:space-between;${style}"><span>${l}</span><span>${r}</span></div>`;
    const items = o.items.filter((i) => i.status !== 'cancelled');
    const html = `<div style="font-family:ui-monospace,'Segoe UI',Tahoma,monospace;max-width:320px;margin:auto">
      <div style="text-align:center"><strong>${esc(restaurantName())}</strong><br>${esc(o.table_name)} · #${o.id}<br>${fmtDateTime(o.closed_at || new Date().toISOString())}</div><hr>
      ${items.map((i) => line(`${i.qty}× ${esc(I18N.loc(i, 'name'))}`, money(i.price * i.qty))).join('')}<hr>
      ${line(t('subtotal'), money(o.subtotal))}
      ${o.discount ? line(t('discount'), `-${money(o.discount)}`) : ''}
      ${o.tax ? line(t('tax'), money(o.tax)) : ''}
      ${line(t('totalCaps'), money(o.total), 'font-weight:bold;font-size:1.2em')}
      ${o.payment_method ? `<div style="text-align:center;margin-top:6px">${esc(t('paidBy', { method: t(`pay_${o.payment_method}`) }))}</div>` : ''}
      <div style="text-align:center;margin-top:10px">${esc(t('thankYou'))}</div></div>`;
    const w = window.open('', '_blank');
    w.document.write(`<!doctype html><html lang="${I18N.lang}" dir="${I18N.dir}"><title>${esc(t('receipt'))}</title><body onload="print()">${html}</body></html>`);
    w.document.close();
  }

  function connectSocket(opts) {
    // eslint-disable-next-line no-undef
    return io(opts);
  }

  return {
    api, esc, money, timeAgo, minutesSince, fmtDateTime, fmtTime, toast, applyTheme, themeVars, styleOf, loadSettings, brandHtml,
    restaurantName, requireUser, logout, beep, modal, confirm, connectSocket, printReceipt,
    get settings() { return settings; },
  };
})();
