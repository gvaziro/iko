// Японский текст хранится с разметкой: «私[わたし] は 学生[がくせい] です。»
// Пробел делит предложение на слова, в скобках чтение стоящих перед ними иероглифов. Код общий для сборки, озвучки и приложения.

const SEG = /([0-9０-９一-鿿々〆]+)\[([ぁ-ゖァ-ヺー]+)\]/g;
/** Текст, каким его видят в книге: «私は学生です。» @type {(s: string) => string} */
export const bare = (m) => m.replace(/\[[^\]]*\]/g, '').replace(/ /g, '');
/** Тот же текст каной: «わたしはがくせいです。» @type {(s: string) => string} */
export const kana = (m) => m.replace(SEG, '$2').replace(/ /g, '');
/** Без пробелов, но с чтениями: ключ записи. @type {(s: string) => string} */
export const tight = (m) => m.replace(/ /g, '').trim();
/** @type {(m: string) => string[]} */
export const tokens = (m) => m.split(' ').filter(Boolean);
/** Куски для показа фуриганы: [{ t: '学生', r: 'がくせい' }, { t: 'です' }] @param {string} m @returns {{ t: string; r?: string }[]} */
export function ruby(m) {
  const out = []; let at = 0;
  for (const x of m.matchAll(SEG)) { if (x.index > at) out.push({ t: m.slice(at, x.index) }); out.push({ t: x[1], r: x[2] }); at = x.index + x[0].length; }
  if (at < m.length) out.push({ t: m.slice(at) });
  return out;
}
/** @type {(s: string) => string} */
export const hira = (s) => s.replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 96));
const PUNCT = /[\s。、！？!?.,…・「」『』（）()〜~：:;；"“”«»]/g;
/** Слово без знаков препинания: ключ для перевода по касанию. @type {(s: string) => string} */
export const strip = (s) => s.replace(PUNCT, '');
/** @type {(s: string) => string} */
export const wordKey = (m) => strip(bare(m));
/** Кана без знаков и разницы между азбуками: так сравниваем ответы. @type {(s: string) => string} */
export const flat = (s) => hira(strip(s)).toLowerCase();

// ——— ввод латиницей ———
const BASE = {
  a: 'あ', i: 'い', u: 'う', e: 'え', o: 'お', yi: 'い', wu: 'う', whu: 'う', wi: 'うぃ', we: 'うぇ',
  ka: 'か', ki: 'き', ku: 'く', ke: 'け', ko: 'こ', ga: 'が', gi: 'ぎ', gu: 'ぐ', ge: 'げ', go: 'ご',
  sa: 'さ', si: 'し', shi: 'し', su: 'す', se: 'せ', so: 'そ', za: 'ざ', zi: 'じ', ji: 'じ', zu: 'ず', ze: 'ぜ', zo: 'ぞ',
  ta: 'た', ti: 'ち', chi: 'ち', tu: 'つ', tsu: 'つ', te: 'て', to: 'と', da: 'だ', di: 'ぢ', du: 'づ', dzu: 'づ', de: 'で', do: 'ど',
  na: 'な', ni: 'に', nu: 'ぬ', ne: 'ね', no: 'の', ha: 'は', hi: 'ひ', hu: 'ふ', fu: 'ふ', he: 'へ', ho: 'ほ',
  ba: 'ば', bi: 'び', bu: 'ぶ', be: 'べ', bo: 'ぼ', pa: 'ぱ', pi: 'ぴ', pu: 'ぷ', pe: 'ぺ', po: 'ぽ',
  ma: 'ま', mi: 'み', mu: 'む', me: 'め', mo: 'も', ya: 'や', yu: 'ゆ', yo: 'よ', ra: 'ら', ri: 'り', ru: 'る', re: 'れ', ro: 'ろ',
  la: 'ら', li: 'り', lu: 'る', le: 'れ', lo: 'ろ', wa: 'わ', wo: 'を', nn: 'ん', "n'": 'ん', xn: 'ん',
  fa: 'ふぁ', fi: 'ふぃ', fe: 'ふぇ', fo: 'ふぉ', she: 'しぇ', che: 'ちぇ', je: 'じぇ', thi: 'てぃ', dhi: 'でぃ', twu: 'とぅ', dwu: 'どぅ', va: 'ゔぁ', vi: 'ゔぃ', vu: 'ゔ', ve: 'ゔぇ', vo: 'ゔぉ',
  xa: 'ぁ', xi: 'ぃ', xu: 'ぅ', xe: 'ぇ', xo: 'ぉ', xya: 'ゃ', xyu: 'ゅ', xyo: 'ょ', xtu: 'っ', xtsu: 'っ', ja: 'じゃ', ju: 'じゅ', jo: 'じょ', '-': 'ー',
};
for (const [c, k] of Object.entries({ k: 'き', g: 'ぎ', s: 'し', z: 'じ', j: 'じ', t: 'ち', c: 'ち', d: 'ぢ', n: 'に', h: 'ひ', b: 'び', p: 'ぴ', m: 'み', r: 'り', l: 'り' }))
  for (const [v, s] of Object.entries({ a: 'ゃ', u: 'ゅ', o: 'ょ' })) BASE[`${c}y${v}`] = k + s;
for (const [v, s] of Object.entries({ a: 'ゃ', u: 'ゅ', o: 'ょ' })) { BASE[`sh${v}`] = `し${s}`; BASE[`ch${v}`] = `ち${s}`; }
/** «gakkou» превращается в «がっこう» по мере набора. end: ввод закончен, последняя n тоже станет ん. @param {string} s @param {boolean} [end] */
export function romaji(s, end = false) {
  let out = '', i = 0;
  const t = s.replace(/[Ａ-Ｚａ-ｚ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0)), low = t.toLowerCase();
  while (i < t.length) {
    const c = low[i];
    if (!/[a-z'-]/.test(c)) { out += t[i++]; continue; }
    let hit = '';
    for (let n = Math.min(4, t.length - i); n > 0; n--) if (Object.hasOwn(BASE, low.slice(i, i + n))) { hit = low.slice(i, i + n); break; }
    // «onna»: первая n закрывает слог, вторая начинает следующий.
    if (hit === 'nn' && /[aiueoy]/.test(low[i + 2] ?? '')) { out += 'ん'; i++; continue; }
    if (hit) { out += BASE[hit]; i += hit.length; continue; }
    if (c === 'n' && (low[i + 1] ? !/[aiueoyn']/.test(low[i + 1]) : end)) { out += 'ん'; i++; continue; }
    if (/[bcdfghjklmpqrstvwxyz]/.test(c) && (low[i + 1] === c || (c === 't' && low[i + 1] === 'c'))) { out += 'っ'; i++; continue; }
    out += t[i++];
  }
  return out;
}
/** Хирагана в катакану: нужна прописям и проверке азбук. @type {(s: string) => string} */
export const kata = (s) => s.replace(/[ぁ-ゖ]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 96));
/** Мора: единица длины. きょ это одна мора, っ и ん по одной. @type {(s: string) => string[]} */
export const moras = (s) => s.match(/[^ゃゅょぁぃぅぇぉャュョァィゥェォ][ゃゅょぁぃぅぇぉャュョァィゥェォ]?/g) ?? [];
/** Разметка по слову и его чтению: «食べ物» и «たべもの» дают «食[た]べ物[もの]». null, если чтение не подходит. @param {string} word @param {string} yomi @returns {string | null} */
export function markup(word, yomi) {
  const w = word.trim().replace(/\s+/g, ''), runs = w.match(/[0-9０-９一-鿿々〆]+|[^0-9０-９一-鿿々〆]+/g) ?? [], kanji = /^[0-9０-９一-鿿々〆]/;
  if (!runs.some((r) => kanji.test(r))) return w;
  const esc = (x) => hira(x).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const m = flat(yomi).match(new RegExp(`^${runs.map((r) => (kanji.test(r) ? '([ぁ-ゖー]+?)' : esc(strip(r)))).join('')}$`));
  if (!m) return null;
  let i = 0;
  return runs.map((r) => (kanji.test(r) ? `${r}[${m[++i]}]` : r)).join('');
}
/** Долгий гласный как слышится: とうきょう и トーキョー сводятся к одному виду. Нужен, чтобы отличить описку от другого слова. */
const VOWEL = {};
for (const [v, row] of Object.entries({ あ: 'あかさたなはまやらわがざだばぱゃぁ', い: 'いきしちにひみりぎじぢびぴぃ', う: 'うくすつぬふむゆるぐずづぶぷゅぅゔ', え: 'えけせてねへめれげぜでべぺぇ', お: 'おこそとのほもよろをごぞどぼぽょぉ' })) for (const c of row) VOWEL[c] = v;
/** @type {(s: string) => string} */
export const unbar = (s) => { let out = ''; for (const c of s) out += c === 'ー' ? VOWEL[out.at(-1)] ?? 'ー' : c; return out; };
/** @type {(s: string) => string} */
export const sound = (s) => { let out = ''; for (const c of unbar(s)) { const v = VOWEL[out.at(-1)]; out += c === 'う' && v === 'お' ? 'お' : c === 'い' && v === 'え' ? 'え' : c === 'を' ? 'お' : c === 'ぢ' ? 'じ' : c === 'づ' ? 'ず' : c; } return out; };
