// Service worker со списком файлов сборки: приложение открывается без сети.
import { readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { VOICE } from '../shared/hash.js';
const all = readdirSync('dist', { recursive: true, withFileTypes: true }).filter((d) => d.isFile()).map((d) => `${d.parentPath.replace(/\\/g, '/')}/${d.name}`.replace(/^dist/, ''));

// Японский шрифт разрезан на сотню кусков. Заранее нужны только те, где есть знаки курса, остальные догрузятся из сети.
const need = [...readFileSync('scripts/chars.txt', 'utf8')].map((c) => c.codePointAt(0)), spare = new Set();
for (const f of all.filter((x) => x.endsWith('.css'))) {
  const css = readFileSync(`dist${f}`, 'utf8');
  for (const [face] of css.matchAll(/@font-face\{[^}]*\}/g)) {
    if (!face.includes('Zen Maru')) continue;
    const ranges = (/unicode-range:([^;}]+)/.exec(face)?.[1] ?? 'U+0-10FFFF').split(',').map((r) => { const [a, b] = r.trim().slice(2).split('-'); return a.includes('?') ? [parseInt(a.replace(/\?/g, '0'), 16), parseInt(a.replace(/\?/g, 'F'), 16)] : [parseInt(a, 16), parseInt(b ?? a, 16)]; });
    if (!need.some((c) => ranges.some(([a, b]) => c >= a && c <= b))) for (const m of face.matchAll(/url\(([^)]+)\)/g)) spare.add(m[1].replace(/^["']|["']$/g, '').replace(/^.*\/assets\//, '/assets/'));
  }
}
// Старый формат woff давно никому не нужен: его понимают только браузеры, где приложение всё равно не запустится.
for (const f of all) if (f.endsWith('.woff')) rmSync(`dist${f}`);
const files = all.filter((f) => !f.startsWith('/a/') && f !== '/sw.js' && !f.endsWith('.woff') && !spare.has(f) && !/rubik-(arabic|hebrew|cyrillic-ext)/.test(f)).sort();
const h = createHash('sha256');
for (const f of files) h.update(f).update(readFileSync(`dist${f}`));
const list = ['/', ...files.filter((f) => f !== '/index.html')];
writeFileSync('dist/sw.js', `const SHELL = 'iko-${h.digest('hex').slice(0, 12)}', AUDIO = 'iko-audio-v${VOICE}';
const FILES = ${JSON.stringify(list)};
self.addEventListener('install', (e) => e.waitUntil(caches.open(SHELL).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('iko-') && k !== SHELL && k !== AUDIO).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.startsWith('/api/')) return;
  if (u.pathname.startsWith('/a/')) return e.respondWith(caches.open(AUDIO).then(async (c) => {
    const hit = await c.match(u.pathname);
    if (hit) return hit;
    const r = await fetch(u.pathname + '?v=${VOICE}');
    if (r.status === 200) e.waitUntil(c.put(u.pathname, r.clone()));
    return r;
  }));
  const key = e.request.mode === 'navigate' ? '/' : e.request;
  e.respondWith(caches.open(SHELL).then((c) => c.match(key)).then((hit) => hit || fetch(e.request)));
});
`);
const kb = files.reduce((a, f) => a + readFileSync(`dist${f}`).length, 0) / 1024;
console.log(`service worker: ${list.length} файлов, ${Math.round(kb)} КБ, кусков шрифта не берём: ${spare.size / 2}`);
