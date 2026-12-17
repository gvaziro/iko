// Сервер без внешних зависимостей: раздаёт приложение и хранит прогресс семьи в SQLite.
import { createServer } from 'node:http';
import { createServer as createTls } from 'node:https';
import { readFileSync, writeFileSync, mkdirSync, existsSync, statSync, createReadStream } from 'node:fs';
import { join, extname, normalize, sep } from 'node:path';
import { randomBytes, randomUUID, scrypt, timingSafeEqual, createHash } from 'node:crypto';
import { brotliCompressSync, gzipSync, constants } from 'node:zlib';
import { promisify } from 'node:util';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { mergeState, validState } from '../shared/merge.js';

const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '..');
const env = process.env;
const DIST = env.IKO_DIST || join(ROOT, 'dist');
const DATA = env.IKO_DATA || join(ROOT, 'data');
const PORT = Number(env.PORT ?? 8090);
const HOST = env.HOST || '127.0.0.1';
mkdirSync(DATA, { recursive: true });

const cfgFile = join(DATA, 'config.json');
if (!existsSync(cfgFile)) writeFileSync(cfgFile, JSON.stringify({ invite: randomBytes(5).toString('hex') }, null, 2), { mode: 0o600 });
const INVITE = env.IKO_INVITE || JSON.parse(readFileSync(cfgFile, 'utf8')).invite;

const db = new DatabaseSync(join(DATA, 'iko.db'));
db.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;
CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY, name TEXT NOT NULL, key TEXT NOT NULL UNIQUE, salt BLOB NOT NULL, hash BLOB NOT NULL, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, user TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, seen INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS states(user TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, json TEXT NOT NULL, updated INTEGER NOT NULL);`);
const q = {
  byKey: db.prepare('SELECT * FROM users WHERE key=?'),
  addUser: db.prepare('INSERT INTO users VALUES(?,?,?,?,?,?)'),
  addSession: db.prepare('INSERT INTO sessions VALUES(?,?,?)'),
  session: db.prepare('SELECT u.id, u.name, s.seen FROM sessions s JOIN users u ON u.id=s.user WHERE s.token=?'),
  touch: db.prepare('UPDATE sessions SET seen=? WHERE token=?'),
  drop: db.prepare('DELETE FROM sessions WHERE token=?'),
  purge: db.prepare('DELETE FROM sessions WHERE seen<?'),
  state: db.prepare('SELECT json FROM states WHERE user=?'),
  save: db.prepare('INSERT INTO states VALUES(?,?,?) ON CONFLICT(user) DO UPDATE SET json=excluded.json, updated=excluded.updated'),
};

const TTL = 180 * 86400;
const sha = (s) => createHash('sha256').update(s).digest('hex');
const hashPw = (pw, salt) => promisify(scrypt)(pw.normalize('NFKC'), salt, 32);
const same = (a, b) => { const x = createHash('sha256').update(a).digest(), y = createHash('sha256').update(b).digest(); return timingSafeEqual(x, y); };
class Bad extends Error { constructor(status, msg) { super(msg); this.status = status; } }

// За прокси на этой же машине адрес клиента берём из заголовка, снаружи заголовку не верим.
const local = (req) => ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress);
const ip = (req) => (local(req) && String(req.headers['x-forwarded-for'] ?? '').split(',').pop().trim()) || req.socket.remoteAddress;
const secure = (req) => !!req.socket.encrypted || (local(req) && req.headers['x-forwarded-proto'] === 'https');

const tries = new Map();
function limit(key, max = 10, ms = 15 * 60000) {
  const now = Date.now(), t = tries.get(key);
  if (!t || t.until < now) { tries.set(key, { n: 1, until: now + ms }); return; }
  if (++t.n > max) throw new Bad(429, 'Слишком много попыток. Подожди 15 минут.');
}
setInterval(() => { const now = Date.now(); for (const [k, t] of tries) if (t.until < now) tries.delete(k); q.purge.run(now - TTL * 1000); }, 3600000).unref();

async function body(req, max) {
  if (!String(req.headers['content-type']).startsWith('application/json')) throw new Bad(415, 'Нужен JSON');
  const parts = []; let n = 0;
  for await (const c of req) { n += c.length; if (n > max) throw new Bad(413, 'Слишком большой запрос'); parts.push(c); }
  try { const j = JSON.parse(Buffer.concat(parts).toString('utf8')); if (j && typeof j === 'object') return j; } catch { /* ниже */ }
  throw new Bad(400, 'Не получилось прочитать запрос');
}
const cookie = (req) => /(?:^|;\s*)iko=([\w-]+)/.exec(req.headers.cookie ?? '')?.[1];
const setCookie = (req, res, v, age) => res.setHeader('set-cookie', `iko=${v}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${age}${secure(req) ? '; Secure' : ''}`);
function open(req, res, user) {
  const t = randomBytes(32).toString('base64url');
  q.addSession.run(sha(t), user.id, Date.now());
  setCookie(req, res, t, TTL);
  return { user: { id: user.id, name: user.name } };
}
function who(req, res) {
  const t = cookie(req), u = t && q.session.get(sha(t));
  if (!u || u.seen < Date.now() - TTL * 1000) throw new Bad(401, 'Нужно войти');
  if (u.seen < Date.now() - 86400000) { q.touch.run(Date.now(), sha(t)); setCookie(req, res, t, TTL); }
  return u;
}

const routes = {
  'GET health': () => ({ ok: true }),
  'POST register': async (req, res) => {
    const b = await body(req, 4096), name = String(b.name ?? '').trim(), pw = String(b.password ?? '');
    limit(`reg:${ip(req)}`);
    if (!same(String(b.invite ?? '').trim().toLowerCase(), INVITE.toLowerCase())) throw new Bad(403, 'Неверный код приглашения');
    if (name.length < 2 || name.length > 30) throw new Bad(400, 'Имя: от 2 до 30 символов');
    if (pw.length < 8 || pw.length > 200) throw new Bad(400, 'Пароль: не меньше 8 символов');
    const key = name.normalize('NFKC').toLowerCase();
    if (q.byKey.get(key)) throw new Bad(409, 'Такое имя уже занято');
    const salt = randomBytes(16), hash = await hashPw(pw, salt), user = { id: randomUUID(), name };
    try { q.addUser.run(user.id, name, key, salt, hash, Date.now()); } catch { throw new Bad(409, 'Такое имя уже занято'); }
    return open(req, res, user);
  },
  'POST login': async (req, res) => {
    const b = await body(req, 4096), key = String(b.name ?? '').trim().normalize('NFKC').toLowerCase();
    limit(`in:${ip(req)}`, 30); limit(`in:${key}`);
    const u = q.byKey.get(key);
    // Для чужого имени тоже считаем хеш, чтобы по времени ответа нельзя было узнать, кто зарегистрирован.
    const h = await hashPw(String(b.password ?? '').slice(0, 200), u?.salt ?? Buffer.alloc(16));
    if (!u || !timingSafeEqual(h, Buffer.from(u.hash))) throw new Bad(401, 'Неверное имя или пароль');
    tries.delete(`in:${key}`);
    return open(req, res, u);
  },
  'POST logout': async (req, res) => { const t = cookie(req); if (t) q.drop.run(sha(t)); setCookie(req, res, '', 0); return { ok: true }; },
  'POST sync': async (req, res) => {
    const u = who(req, res), { state } = await body(req, 4e6);
    if (!validState(state)) throw new Bad(400, 'Повреждённые данные прогресса');
    const row = q.state.get(u.id); // дальше всё синхронно, параллельный запрос не вклинится
    const merged = row ? mergeState(JSON.parse(row.json), state) : state;
    q.save.run(u.id, JSON.stringify(merged), Date.now());
    return { state: merged };
  },
};

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.mp3': 'audio/mpeg', '.woff2': 'font/woff2', '.png': 'image/png', '.svg': 'image/svg+xml' };
const packed = new Map();
function file(req, res, path) {
  let f = normalize(join(DIST, path));
  if (f !== DIST && !f.startsWith(DIST + sep)) throw new Bad(404, 'Не найдено');
  let st = statSync(f, { throwIfNoEntry: false });
  if (!st?.isFile()) {
    if (extname(path)) throw new Bad(404, 'Не найдено'); // у страниц приложения нет расширения
    f = join(DIST, 'index.html'); st = statSync(f, { throwIfNoEntry: false });
    if (!st) throw new Bad(503, 'Приложение не собрано: npm run build');
  }
  const ext = extname(f), tag = `"${st.size.toString(36)}-${Math.round(st.mtimeMs).toString(36)}"`;
  res.setHeader('content-type', TYPES[ext] ?? 'application/octet-stream');
  res.setHeader('etag', tag);
  res.setHeader('cache-control', path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : path.startsWith('/a/') ? 'public, max-age=2592000' : 'no-cache');
  if (req.headers['if-none-match'] === tag) { res.statusCode = 304; return res.end(); }
  const acc = String(req.headers['accept-encoding'] ?? '');
  const enc = /\.(html|js|css|json|svg|webmanifest)$/.test(f) && (/\bbr\b/.test(acc) ? 'br' : /\bgzip\b/.test(acc) ? 'gzip' : '');
  if (enc) {
    const k = enc + f + tag;
    if (!packed.has(k)) { const raw = readFileSync(f); packed.set(k, enc === 'br' ? brotliCompressSync(raw, { params: { [constants.BROTLI_PARAM_QUALITY]: 9 } }) : gzipSync(raw)); }
    res.setHeader('content-encoding', enc); res.setHeader('vary', 'accept-encoding');
    return res.end(req.method === 'HEAD' ? undefined : packed.get(k));
  }
  res.setHeader('content-length', st.size);
  if (req.method === 'HEAD') return res.end();
  createReadStream(f).on('error', () => res.destroy()).pipe(res);
}

async function handle(req, res) {
  res.setHeader('x-content-type-options', 'nosniff');
  res.setHeader('referrer-policy', 'no-referrer');
  res.setHeader('permissions-policy', 'microphone=(self), camera=(), geolocation=()');
  res.setHeader('content-security-policy', "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; media-src 'self' blob: data:; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
  if (secure(req)) res.setHeader('strict-transport-security', 'max-age=15552000');
  try {
    let path;
    try { path = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { throw new Bad(400, 'Неверный адрес'); }
    if (path.startsWith('/api/')) {
      res.setHeader('cache-control', 'no-store');
      const r = routes[`${req.method} ${path.slice(5)}`];
      if (!r) throw new Bad(404, 'Не найдено');
      const out = await r(req, res);
      res.setHeader('content-type', 'application/json; charset=utf-8');
      return res.end(JSON.stringify(out));
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') throw new Bad(405, 'Так нельзя');
    file(req, res, path);
  } catch (e) {
    if (!(e instanceof Bad)) console.error(e);
    if (res.headersSent) return res.destroy();
    for (const h of ['etag', 'cache-control', 'content-encoding']) res.removeHeader(h);
    res.statusCode = e instanceof Bad ? e.status : 500;
    res.setHeader('content-type', 'application/json; charset=utf-8');
    res.end(JSON.stringify({ error: e instanceof Bad ? e.message : 'Ошибка сервера' }));
  }
}

const tls = env.TLS_CERT && env.TLS_KEY;
const server = tls ? createTls({ cert: readFileSync(env.TLS_CERT), key: readFileSync(env.TLS_KEY) }, handle) : createServer(handle);
server.listen(PORT, HOST, () => {
  console.log(`Iko: ${tls ? 'https' : 'http'}://${HOST}:${server.address().port}`);
  console.log(`Код приглашения для новых профилей: ${INVITE}`);
});
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => server.close(() => { db.close(); process.exit(0); }) && server.closeAllConnections());
