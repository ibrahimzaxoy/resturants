const { DatabaseSync } = require('node:sqlite');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { hashPassword, verifyPassword } = require('./passwords');
const { toCents } = require('./money');

const DATA_DIR = path.join(__dirname, '..', 'data');
fs.mkdirSync(DATA_DIR, { recursive: true });

const db = new DatabaseSync(path.join(DATA_DIR, 'restaurant.db'));
db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');

const NOW = "(strftime('%Y-%m-%dT%H:%M:%fZ','now'))";

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  name          TEXT NOT NULL,
  username      TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT NOT NULL,
  role          TEXT NOT NULL CHECK (role IN ('admin','waiter','kitchen')),
  active        INTEGER NOT NULL DEFAULT 1,
  created_at    TEXT NOT NULL DEFAULT ${NOW}
);

CREATE TABLE IF NOT EXISTS sessions (
  token      TEXT PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT ${NOW}
);

CREATE TABLE IF NOT EXISTS categories (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  name        TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  image       TEXT NOT NULL DEFAULT '',
  station     TEXT NOT NULL DEFAULT 'kitchen' CHECK (station IN ('kitchen','bar')),
  sort_order  INTEGER NOT NULL DEFAULT 0,
  active      INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS products (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  category_id INTEGER NOT NULL REFERENCES categories(id) ON DELETE RESTRICT,
  name        TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  price       INTEGER NOT NULL DEFAULT 0, -- cents, see src/money.js
  image       TEXT NOT NULL DEFAULT '',
  available   INTEGER NOT NULL DEFAULT 1,
  active      INTEGER NOT NULL DEFAULT 1,
  sort_order  INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS tables (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  name       TEXT NOT NULL UNIQUE COLLATE NOCASE,
  area       TEXT NOT NULL DEFAULT 'Main hall',
  seats      INTEGER NOT NULL DEFAULT 4,
  status     TEXT NOT NULL DEFAULT 'available' CHECK (status IN ('available','occupied','cleaning')),
  token      TEXT NOT NULL UNIQUE,
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS orders (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  table_id       INTEGER REFERENCES tables(id) ON DELETE SET NULL,
  table_name     TEXT NOT NULL,
  waiter_id      INTEGER REFERENCES users(id) ON DELETE SET NULL,
  waiter_name    TEXT NOT NULL DEFAULT '',
  guests         INTEGER NOT NULL DEFAULT 1,
  status         TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','paid','cancelled')),
  payment_method TEXT NOT NULL DEFAULT '',
  subtotal       INTEGER NOT NULL DEFAULT 0, -- cents
  discount       INTEGER NOT NULL DEFAULT 0,
  tax            INTEGER NOT NULL DEFAULT 0,
  total          INTEGER NOT NULL DEFAULT 0,
  opened_at      TEXT NOT NULL DEFAULT ${NOW},
  closed_at      TEXT
);
CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status);
CREATE INDEX IF NOT EXISTS idx_orders_closed ON orders(closed_at);

CREATE TABLE IF NOT EXISTS order_items (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id   INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id INTEGER REFERENCES products(id) ON DELETE SET NULL,
  name       TEXT NOT NULL,
  price      INTEGER NOT NULL, -- cents
  qty        INTEGER NOT NULL DEFAULT 1,
  note       TEXT NOT NULL DEFAULT '',
  station    TEXT NOT NULL DEFAULT 'kitchen',
  batch      INTEGER NOT NULL DEFAULT 1,
  status     TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','preparing','ready','served','cancelled')),
  created_at TEXT NOT NULL DEFAULT ${NOW},
  updated_at TEXT NOT NULL DEFAULT ${NOW}
);
CREATE INDEX IF NOT EXISTS idx_items_order ON order_items(order_id);
CREATE INDEX IF NOT EXISTS idx_items_status ON order_items(status);

CREATE TABLE IF NOT EXISTS calls (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  table_id    INTEGER NOT NULL REFERENCES tables(id) ON DELETE CASCADE,
  kind        TEXT NOT NULL CHECK (kind IN ('waiter','bill')),
  created_at  TEXT NOT NULL DEFAULT ${NOW},
  resolved_at TEXT,
  resolved_by INTEGER REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

-- Customers' phones that allowed notifications on the QR menu (see src/push.js).
CREATE TABLE IF NOT EXISTS push_subscriptions (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  endpoint   TEXT NOT NULL UNIQUE,
  p256dh     TEXT NOT NULL,
  auth       TEXT NOT NULL,
  lang       TEXT NOT NULL DEFAULT 'en',
  created_at TEXT NOT NULL DEFAULT ${NOW}
);

-- Messages the admin schedules, sent once a day at send_time (HH:MM, server time).
CREATE TABLE IF NOT EXISTS push_messages (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  title        TEXT NOT NULL DEFAULT '',
  title_ar     TEXT NOT NULL DEFAULT '',
  body         TEXT NOT NULL DEFAULT '',
  body_ar      TEXT NOT NULL DEFAULT '',
  send_time    TEXT NOT NULL DEFAULT '10:00',
  active       INTEGER NOT NULL DEFAULT 1,
  last_sent_on TEXT NOT NULL DEFAULT ''
);

-- The server's push key pair, kept out of settings so it is never sent to a browser.
CREATE TABLE IF NOT EXISTS push_keys (
  id          INTEGER PRIMARY KEY CHECK (id = 1),
  public_key  TEXT NOT NULL,
  private_key TEXT NOT NULL
);
`);

// Columns added after the first version; existing databases get them on start-up.
function addColumn(table, column, definition) {
  const exists = db.prepare(`PRAGMA table_info(${table})`).all().some((c) => c.name === column);
  if (!exists) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
}
addColumn('categories', 'name_ar', "TEXT NOT NULL DEFAULT ''");
addColumn('categories', 'description_ar', "TEXT NOT NULL DEFAULT ''");
addColumn('products', 'name_ar', "TEXT NOT NULL DEFAULT ''");
addColumn('products', 'description_ar', "TEXT NOT NULL DEFAULT ''");
addColumn('order_items', 'name_ar', "TEXT NOT NULL DEFAULT ''");
// Set for new or admin-reset accounts; the user must pick their own password before using the system.
addColumn('users', 'must_change_password', 'INTEGER NOT NULL DEFAULT 0');
// Last request made with this session; empty means "not used since login" (created_at applies).
addColumn('sessions', 'last_seen_at', "TEXT NOT NULL DEFAULT ''");

// Databases from before money was stored in cents still have REAL amount columns.
// SQLite cannot change a column type, so each such table is rebuilt with INTEGER cents.
const MONEY_COLUMNS = { products: ['price'], orders: ['subtotal', 'discount', 'tax', 'total'], order_items: ['price'] };

function migrateMoneyToCents() {
  const columnType = (table, column) => db.prepare(`PRAGMA table_info(${table})`).all().find((c) => c.name === column).type;
  const todo = Object.entries(MONEY_COLUMNS).filter(([table, cols]) => columnType(table, cols[0]) === 'REAL');
  if (!todo.length) return;

  // Keep the database exactly as it was before the change.
  const backupDir = path.join(DATA_DIR, '..', 'backups');
  fs.mkdirSync(backupDir, { recursive: true });
  const backupFile = path.join(backupDir, `before-cents-${new Date().toISOString().replace(/[:.]/g, '-')}.db`);
  db.prepare('VACUUM INTO ?').run(backupFile);

  // Foreign keys must be off while a referenced table is dropped and recreated.
  db.exec('PRAGMA foreign_keys = OFF');
  try {
    tx(() => {
      for (const [table, cols] of todo) {
        const { sql } = db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = ?").get(table);
        const indexes = db.prepare("SELECT sql FROM sqlite_master WHERE type = 'index' AND tbl_name = ? AND sql IS NOT NULL").all(table);
        let createSql = sql.replace(/^CREATE TABLE\s+"?\w+"?/i, `CREATE TABLE ${table}__cents`);
        for (const c of cols) createSql = createSql.replace(new RegExp(`(\\b${c}\\s+)REAL\\b`), '$1INTEGER');
        db.exec(createSql);
        const names = db.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name);
        const values = names.map((c) => (cols.includes(c) ? `CAST(ROUND(${c} * 100) AS INTEGER)` : c));
        db.exec(`INSERT INTO ${table}__cents (${names.join(', ')}) SELECT ${values.join(', ')} FROM ${table}`);
        db.exec(`DROP TABLE ${table}`);
        db.exec(`ALTER TABLE ${table}__cents RENAME TO ${table}`);
        for (const { sql: indexSql } of indexes) db.exec(indexSql);
      }
      if (db.prepare('PRAGMA foreign_key_check').all().length) throw new Error('Foreign key check failed after money migration');
    });
  } finally {
    db.exec('PRAGMA foreign_keys = ON');
  }
  console.log(`Money is now stored in cents. Backup of the old database: ${backupFile}`);
}
migrateMoneyToCents();

// Visual themes (seasonal or custom). Dates are 'YYYY-MM-DD'; with repeat_yearly only month-day counts.
db.exec(`
CREATE TABLE IF NOT EXISTS themes (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  name              TEXT NOT NULL,
  name_ar           TEXT NOT NULL DEFAULT '',
  mode              TEXT NOT NULL DEFAULT 'light' CHECK (mode IN ('light','dark')),
  primary_color     TEXT NOT NULL DEFAULT '#e85d2a',
  accent_color      TEXT NOT NULL DEFAULT '#1f9d55',
  bg_color          TEXT NOT NULL DEFAULT '#f6f5f3',
  surface_color     TEXT NOT NULL DEFAULT '#ffffff',
  decoration        TEXT NOT NULL DEFAULT 'none',
  decoration_emojis TEXT NOT NULL DEFAULT '',
  banner_text       TEXT NOT NULL DEFAULT '',
  banner_text_ar    TEXT NOT NULL DEFAULT '',
  hero_image        TEXT NOT NULL DEFAULT '',
  start_date        TEXT NOT NULL DEFAULT '',
  end_date          TEXT NOT NULL DEFAULT '',
  repeat_yearly     INTEGER NOT NULL DEFAULT 1,
  sort_order        INTEGER NOT NULL DEFAULT 0
);
`);

const DEFAULT_SETTINGS = {
  restaurant_name: 'My Restaurant',
  restaurant_name_ar: 'مطعمي',
  tagline: 'Fresh food, made with love',
  tagline_ar: 'طعام طازج يُحضّر بحب',
  default_language: 'en',
  logo: '',
  currency: '$',
  tax_rate: '0',
  primary_color: '#e85d2a',
  theme_mode: 'light',
  menu_welcome: 'Welcome! Browse our menu and call your waiter when you are ready.',
  menu_welcome_ar: 'أهلاً بكم! تصفحوا قائمتنا واطلبوا النادل عندما تكونون جاهزين.',
  public_base_url: '',
  // AI photo enhancement (Nano Banana). The key is secret: never sent to browsers.
  gemini_api_key: '',
  ai_image_model: 'gemini-nano-banana-2.1',
  ai_auto_enhance: '1',
  ai_style_prompt: '',
  // Base theme used when no holiday theme is scheduled for today.
  active_theme_id: '',
  theme_auto: '1',
};

// Built-in holiday themes, added once when the themes table is empty.
function seedThemes() {
  if (db.prepare('SELECT COUNT(*) AS n FROM themes').get().n > 0) return;
  const old = Object.fromEntries(db.prepare('SELECT key, value FROM settings').all().map((r) => [r.key, r.value]));
  const dark = old.theme_mode === 'dark';
  const year = new Date().getFullYear();
  const presets = [
    { name: 'Classic', name_ar: 'الكلاسيكي', mode: dark ? 'dark' : 'light', primary_color: old.primary_color || '#e85d2a', accent_color: '#1f9d55',
      bg_color: dark ? '#141312' : '#f6f5f3', surface_color: dark ? '#1e1c1a' : '#ffffff', decoration: 'none' },
    { name: 'Christmas', name_ar: 'عيد الميلاد', mode: 'light', primary_color: '#c0392b', accent_color: '#1e7b4a', bg_color: '#fbf6ef', surface_color: '#ffffff',
      decoration: 'snow', banner_text: 'Merry Christmas! 🎄', banner_text_ar: 'عيد ميلاد مجيد! 🎄', start_date: `${year}-12-15`, end_date: `${year + 1}-01-02` },
    { name: 'Halloween', name_ar: 'الهالوين', mode: 'dark', primary_color: '#f2761d', accent_color: '#8e44ad', bg_color: '#17121c', surface_color: '#231b2b',
      decoration: 'bats', banner_text: 'Happy Halloween! 🎃', banner_text_ar: 'هالوين سعيد! 🎃', start_date: `${year}-10-25`, end_date: `${year}-10-31` },
    { name: 'Nawroz', name_ar: 'نوروز', mode: 'light', primary_color: '#1e8f4e', accent_color: '#e53935', bg_color: '#f4fbf3', surface_color: '#ffffff',
      decoration: 'flowers', banner_text: 'Happy Nawroz! 🔥🌷', banner_text_ar: 'نوروز مبارك! 🔥🌷', start_date: `${year}-03-18`, end_date: `${year}-03-24` },
    // Eid follows the lunar calendar, so its dates have to be set each year.
    { name: 'Eid', name_ar: 'العيد', mode: 'dark', primary_color: '#c9a227', accent_color: '#1a8a7e', bg_color: '#0d2326', surface_color: '#133236',
      decoration: 'lanterns', banner_text: 'Eid Mubarak! 🌙', banner_text_ar: 'عيد مبارك! 🌙', repeat_yearly: 0 },
  ];
  const cols = ['name', 'name_ar', 'mode', 'primary_color', 'accent_color', 'bg_color', 'surface_color', 'decoration', 'banner_text', 'banner_text_ar', 'start_date', 'end_date', 'repeat_yearly', 'sort_order'];
  const insert = db.prepare(`INSERT INTO themes (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`);
  tx(() => presets.forEach((p, i) => {
    const row = { banner_text: '', banner_text_ar: '', start_date: '', end_date: '', repeat_yearly: 1, ...p, sort_order: i };
    insert.run(...cols.map((c) => row[c]));
  }));
}

// Settings that only the server may read.
const SECRET_SETTINGS = ['gemini_api_key'];

function newToken(bytes = 9) {
  return crypto.randomBytes(bytes).toString('base64url');
}

function tx(fn) {
  db.exec('BEGIN');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

function seed() {
  const insertSetting = db.prepare('INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)');
  for (const [k, v] of Object.entries(DEFAULT_SETTINGS)) insertSetting.run(k, v);
  seedThemes();

  if (db.prepare('SELECT COUNT(*) AS n FROM users').get().n > 0) return;

  tx(() => {
    const addUser = db.prepare('INSERT INTO users (name, username, password_hash, role, must_change_password) VALUES (?, ?, ?, ?, 1)');
    addUser.run('Administrator', 'admin', hashPassword('admin123'), 'admin');
    addUser.run('Sara', 'waiter', hashPassword('waiter123'), 'waiter');
    addUser.run('Kitchen screen', 'kitchen', hashPassword('kitchen123'), 'kitchen');

    const addTable = db.prepare('INSERT INTO tables (name, area, seats, token, sort_order) VALUES (?, ?, ?, ?, ?)');
    for (let i = 1; i <= 8; i++) addTable.run(`T${i}`, i <= 6 ? 'Main hall' : 'Terrace', i % 3 === 0 ? 6 : 4, newToken(), i);

    const addCat = db.prepare('INSERT INTO categories (name, name_ar, description, description_ar, station, sort_order) VALUES (?, ?, ?, ?, ?, ?)');
    const addProd = db.prepare('INSERT INTO products (category_id, name, name_ar, description, description_ar, price, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?)');
    const menu = [
      ['Starters', 'المقبلات', 'Light bites to begin', 'لقمات خفيفة للبداية', 'kitchen', [
        ['Hummus', 'حمص', 'Chickpea purée, tahini, olive oil, warm bread', 'حمص بالطحينة وزيت الزيتون مع خبز ساخن', 4.5],
        ['Lentil soup', 'شوربة عدس', 'Red lentils, cumin, lemon', 'عدس أحمر وكمون وليمون', 3.75],
        ['Fattoush', 'فتوش', 'Crisp vegetables, toasted bread, sumac dressing', 'خضار طازجة وخبز محمص وصلصة السماق', 5],
      ]],
      ['Main dishes', 'الأطباق الرئيسية', 'Served with rice or fries', 'تقدم مع الأرز أو البطاطا', 'kitchen', [
        ['Chicken shawarma plate', 'صحن شاورما دجاج', 'Marinated chicken, garlic sauce, pickles', 'دجاج متبل مع الثوم والمخلل', 11],
        ['Mixed grill', 'مشاوي مشكلة', 'Kebab, shish tawook, lamb chops', 'كباب وشيش طاووق وريش غنم', 16.5],
        ['Beef burger', 'برغر لحم', '180g beef, cheddar, house sauce', 'لحم 180 غ مع جبنة شيدر وصلصة خاصة', 10.5],
        ['Grilled salmon', 'سلمون مشوي', 'Lemon butter, seasonal vegetables', 'زبدة بالليمون وخضار موسمية', 15],
      ]],
      ['Desserts', 'الحلويات', 'Something sweet', 'شيء حلو', 'kitchen', [
        ['Kunafa', 'كنافة', 'Warm cheese pastry, syrup, pistachio', 'كنافة بالجبن مع القطر والفستق', 5.5],
        ['Chocolate cake', 'كيكة الشوكولاتة', 'Dark chocolate, vanilla ice cream', 'شوكولاتة داكنة مع آيس كريم الفانيلا', 5],
      ]],
      ['Drinks', 'المشروبات', 'Hot and cold', 'ساخنة وباردة', 'bar', [
        ['Fresh orange juice', 'عصير برتقال طازج', '', '', 3.5],
        ['Lemon mint', 'ليمون بالنعناع', 'Blended lemon and fresh mint', 'ليمون مخفوق مع نعناع طازج', 3.5],
        ['Turkish coffee', 'قهوة تركية', '', '', 2.5],
        ['Mineral water', 'مياه معدنية', '500ml', '500 مل', 1],
      ]],
    ];
    menu.forEach(([name, nameAr, desc, descAr, station, products], ci) => {
      const catId = addCat.run(name, nameAr, desc, descAr, station, ci).lastInsertRowid;
      products.forEach(([pn, pnAr, pd, pdAr, price], pi) => addProd.run(catId, pn, pnAr, pd, pdAr, toCents(price), pi));
    });
  });

  console.log('Seeded demo data. Logins: admin/admin123, waiter/waiter123, kitchen/kitchen123');
}

seed();

// Installs from before must_change_password existed: anyone still on a published demo password must change it.
const DEMO_PASSWORDS = { admin: 'admin123', waiter: 'waiter123', kitchen: 'kitchen123' };
for (const [username, password] of Object.entries(DEMO_PASSWORDS)) {
  const user = db.prepare('SELECT id, password_hash FROM users WHERE username = ? AND must_change_password = 0').get(username);
  if (user && verifyPassword(password, user.password_hash)) db.prepare('UPDATE users SET must_change_password = 1 WHERE id = ?').run(user.id);
}

function getSettings() {
  const rows = db.prepare('SELECT key, value FROM settings').all();
  const out = { ...DEFAULT_SETTINGS };
  for (const r of rows) out[r.key] = r.value;
  return out;
}

module.exports = { db, tx, newToken, getSettings, DEFAULT_SETTINGS, SECRET_SETTINGS };
