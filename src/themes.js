// Decides which theme is shown right now: a holiday theme on its dates, otherwise the chosen base theme.
const { db, getSettings } = require('./db');

const DECORATIONS = ['none', 'snow', 'bats', 'flowers', 'lanterns', 'confetti', 'hearts', 'custom'];

function localDate(now = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
}

// With repeat_yearly only month-day is compared, and a range may wrap past New Year (Dec 15 → Jan 2).
function covers(theme, today) {
  if (!theme.start_date || !theme.end_date) return false;
  if (!theme.repeat_yearly) return theme.start_date <= today && today <= theme.end_date;
  const md = today.slice(5);
  const s = theme.start_date.slice(5);
  const e = theme.end_date.slice(5);
  return s <= e ? s <= md && md <= e : md >= s || md <= e;
}

// Days covered, used to prefer the most specific theme when several match.
function span(theme) {
  const days = (Date.parse(theme.end_date) - Date.parse(theme.start_date)) / 86400000;
  return days >= 0 ? days : days + 365;
}

function state(now = new Date()) {
  const themes = db.prepare('SELECT * FROM themes ORDER BY sort_order, id').all();
  const s = getSettings();
  const auto = s.theme_auto !== '0';
  const base = themes.find((t) => String(t.id) === String(s.active_theme_id)) || themes[0] || null;
  const today = localDate(now);
  const scheduled = themes.filter((t) => covers(t, today)).sort((a, b) => span(a) - span(b))[0] || null;
  const active = (auto && scheduled) || base;
  return { themes, active, base, scheduled, auto };
}

const activeTheme = () => state().active;

// Open screens are told to refresh when the date moves a holiday theme on or off.
function watch(onChange, everyMs = 5 * 60 * 1000) {
  let last = activeTheme()?.id;
  setInterval(() => {
    const id = activeTheme()?.id;
    if (id !== last) { last = id; onChange(); }
  }, everyMs).unref();
}

module.exports = { DECORATIONS, state, activeTheme, covers, localDate, watch };
