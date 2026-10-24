// Daily database backups into backups/, plus an optional second copy (e.g. a USB drive)
// set with the BACKUP_COPY_DIR environment variable.
const path = require('path');
const fs = require('fs');
const { db } = require('./db');

const ROOT = path.join(__dirname, '..');
const UPLOADS = path.join(ROOT, 'data', 'uploads');
const BACKUP_DIR = path.join(ROOT, 'backups');
const KEEP = 30;
const EVERY_MS = 24 * 60 * 60 * 1000;
const CHECK_MS = 60 * 60 * 1000;
const NAME = /^restaurant-\d{4}-\d{2}-\d{2}_\d{2}-\d{2}-\d{2}\.db$/;

const pad = (n) => String(n).padStart(2, '0');
function stamp(d = new Date()) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}_${pad(d.getHours())}-${pad(d.getMinutes())}-${pad(d.getSeconds())}`;
}

// Newest first.
function listBackups(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter((f) => NAME.test(f)).sort().reverse();
}

function prune(dir) {
  for (const f of listBackups(dir).slice(KEEP)) fs.rmSync(path.join(dir, f), { force: true });
}

function copyTo(dir, dbFile) {
  fs.mkdirSync(dir, { recursive: true });
  fs.copyFileSync(dbFile, path.join(dir, path.basename(dbFile)));
  if (fs.existsSync(UPLOADS)) fs.cpSync(UPLOADS, path.join(dir, 'uploads'), { recursive: true });
  prune(dir);
}

// VACUUM INTO writes a consistent snapshot while the server keeps running.
function backupNow() {
  fs.mkdirSync(BACKUP_DIR, { recursive: true });
  const file = path.join(BACKUP_DIR, `restaurant-${stamp()}.db`);
  const tmp = `${file}.tmp`;
  fs.rmSync(tmp, { force: true });
  db.prepare('VACUUM INTO ?').run(tmp);
  fs.renameSync(tmp, file);
  if (fs.existsSync(UPLOADS)) fs.cpSync(UPLOADS, path.join(BACKUP_DIR, 'uploads'), { recursive: true });
  prune(BACKUP_DIR);
  console.log(`Backup saved: ${file}`);

  const extra = process.env.BACKUP_COPY_DIR;
  if (extra) {
    // A USB drive that is unplugged shows up as a missing drive root; skip it instead of failing.
    if (!fs.existsSync(path.parse(path.resolve(extra)).root)) {
      console.warn(`Backup copy skipped: ${extra} is not connected`);
    } else {
      try {
        copyTo(extra, file);
        console.log(`Backup copied to: ${extra}`);
      } catch (err) {
        console.warn(`Backup copy to ${extra} failed: ${err.message}`);
      }
    }
  }
  return file;
}

function lastBackupTime() {
  const [newest] = listBackups(BACKUP_DIR);
  return newest ? fs.statSync(path.join(BACKUP_DIR, newest)).mtimeMs : 0;
}

function runIfDue() {
  if (Date.now() - lastBackupTime() < EVERY_MS) return;
  try {
    backupNow();
  } catch (err) {
    console.error('Backup failed:', err);
  }
}

// Back up on start if the last one is over a day old, then check every hour.
function schedule() {
  runIfDue();
  setInterval(runIfDue, CHECK_MS).unref();
}

module.exports = { backupNow, schedule, BACKUP_DIR };

// `npm run backup` makes one right away.
if (require.main === module) {
  try { process.loadEnvFile(); } catch {}
  backupNow();
}
