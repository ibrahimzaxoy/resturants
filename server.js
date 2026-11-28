// Optional settings such as BACKUP_COPY_DIR can live in a .env file next to this one.
try { process.loadEnvFile(); } catch {}

const http = require('http');
const path = require('path');
const express = require('express');
require('./src/db');
const { loadUser } = require('./src/auth');
const realtime = require('./src/realtime');
const themes = require('./src/themes');
const backup = require('./src/backup');
const push = require('./src/push');
const { requestLang, translate } = require('./src/i18n');

const PORT = Number(process.env.PORT) || 3000;
const PUBLIC = path.join(__dirname, 'public');

const app = express();
const server = http.createServer(app);
realtime.init(server);
themes.watch(realtime.notify.settings);
backup.schedule();
push.schedule();

// Behind a local tunnel or proxy (needed for https), take the visitor's address from the forwarded header.
app.set('trust proxy', 'loopback');

app.use(express.json({ limit: '6mb' }));
app.use(loadUser);

app.use('/api/auth', require('./src/routes/auth').router);
app.use('/api/public', require('./src/routes/public').router);
app.use('/api/waiter', require('./src/routes/waiter').router);
app.use('/api/kitchen', require('./src/routes/kitchen').router);
app.use('/api/admin', require('./src/routes/admin').router);
app.use('/api', (req, res) => res.status(404).json({ error: translate(requestLang(req), 'notFound'), code: 'notFound' }));

app.use('/uploads', express.static(path.join(__dirname, 'data', 'uploads'), { maxAge: '7d' }));
app.use(express.static(PUBLIC, { extensions: ['html'] }));

// Customer menu opened from a table QR code.
app.get('/m/:token', (_req, res) => res.sendFile(path.join(PUBLIC, 'menu.html')));
// Browse-only menu, opened from a notification (no table, so no ordering or calls).
app.get('/menu', (_req, res) => res.sendFile(path.join(PUBLIC, 'menu.html')));
app.get('/', (_req, res) => res.redirect('/login'));

// Errors thrown in routes (HttpError or unexpected) become JSON responses.
app.use((err, req, res, _next) => {
  const status = err.status || (err.type === 'entity.too.large' ? 413 : 500);
  if (status >= 500 && !err.key) console.error(err);
  // Our own HttpErrors (including 5xx ones such as AI timeouts) carry a message key; anything else is hidden.
  const key = status === 413 ? 'tooLarge' : err.key || 'serverError';
  res.status(status).json({ error: translate(requestLang(req), key, err.vars), code: key });
});

server.listen(PORT, () => {
  const ips = Object.values(require('os').networkInterfaces()).flat()
    .filter((a) => a && a.family === 'IPv4' && !a.internal).map((a) => a.address);
  console.log(`\nRestaurant system running:`);
  console.log(`  This computer:  http://localhost:${PORT}`);
  ips.forEach((ip) => console.log(`  Other devices:  http://${ip}:${PORT}`));
  console.log('');
});
