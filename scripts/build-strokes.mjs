// Порядок черт для прописей: из набора KanjiVG (https://kanjivg.tagaini.net, CC BY-SA 3.0) берёт только знаки курса.
// node scripts/build-strokes.mjs путь/kanjivg.xml.gz
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';

const xml = gunzipSync(readFileSync(process.argv[2])).toString('utf8');
const want = new Set(readFileSync('content/plan.txt', 'utf8').split(/\r?\n/).filter((l) => l.startsWith('kanji: ')).flatMap((l) => [...l.slice(7)]));
for (let c = 0x3041; c <= 0x3093; c++) { want.add(String.fromCharCode(c)); want.add(String.fromCharCode(c + 96)); }
const out = {};
for (const part of xml.split('<kanji id="kvg:kanji_').slice(1)) {
  const ch = String.fromCodePoint(parseInt(part.slice(0, 5), 16));
  if (want.has(ch)) out[ch] = [...part.matchAll(/ d="([^"]+)"/g)].map((m) => m[1].replace(/\d+\.\d+/g, (n) => String(Math.round(n * 10) / 10)));
}
const none = [...want].filter((c) => !out[c]);
if (none.length) console.error(`нет в наборе: ${none.join('')}`);
mkdirSync('src/generated', { recursive: true });
writeFileSync('src/generated/strokes.json', JSON.stringify(out));
console.log(`знаков ${Object.keys(out).length}`);
