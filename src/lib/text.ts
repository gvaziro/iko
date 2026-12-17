import { bare, flat, kana, romaji, ruby, sound, strip, tokens, unbar } from '../../shared/jp.js';
import { allForms, form } from '../../shared/verbs.js';
import { course, packs, units } from './course';

export { bare, kana, strip, tokens };
/** Русский текст для сравнения. */
export const normalize = (s: string) => s.toLowerCase().replace(/ё/g, 'е').replace(/[-‐–—]/g, ' ').replace(/[.,!?…:;"«»“”()']/g, ' ').replace(/\s+/g, ' ').trim();
/** Русский порядок слов свободный: сравниваем набор слов, а не их последовательность. */
export const sameWords = (a: string, b: string) => normalize(a).split(' ').sort().join(' ') === normalize(b).split(' ').sort().join(' ');
const proper = new Set(course.properRu);
export function ruTokens(s: string): string[] {
  const all = s.split(/\s+/);
  return all.map((w) => w.replace(/^[«"(]+|[.,!?…:;»")]+$/g, '')).filter((w) => /[\p{L}\d]/u.test(w))
    .map((w, i) => { const starts = i === 0 || /[.!?…]$/.test(all[i - 1] ?? ''); return !starts || proper.has(w) ? w : w[0].toLowerCase() + w.slice(1); });
}
/** Есть ли в строке что проверять. */
export const typed = (s: string) => strip(s).length > 0;

// ——— словарь курса: чтения и слова ———
const HAN = /[一-鿿々0-9０-９]/;
let book: { read: Map<string, string>; words: Set<string>; max: number } | null = null;
function lexicon() {
  if (book) return book;
  const read = new Map<string, string>(), words = new Set<string>();
  const add = (m: string) => { for (const t of tokens(m)) { const b = strip(bare(t)), k = flat(kana(t)); if (HAN.test(b) && !read.has(b)) read.set(b, k); for (const s of ruby(t)) if (s.r && !read.has(s.t)) read.set(s.t, s.r); words.add(k); } };
  for (const u of units) { u.words.forEach((w) => w.ja.forEach(add)); u.kanji.forEach((k) => k.words.forEach((w) => add(w.ja))); u.phrases.forEach((p) => p.ja.forEach(add)); u.dialogue.lines.forEach((l) => add(l.ja)); }
  for (const k of packs) for (const w of k.words) { w.ja.forEach(add); add(w.ex!.ja); }
  for (const s of course.stories) s.lines.forEach((l) => add(l.ja));
  return (book = { read, words, max: Math.max(...[...read.keys()].map((x) => x.length)) });
}
/** Текст каной. Иероглифы читаем сперва как в ответе, потом по словарю курса. */
export function toKana(s: string, hint = ''): string {
  let x = strip(s);
  for (const seg of ruby(hint).filter((r) => r.r).sort((a, b) => b.t.length - a.t.length)) x = x.split(seg.t).join(seg.r);
  if (HAN.test(x)) {
    const { read, max } = lexicon();
    let out = '';
    for (let i = 0; i < x.length;) {
      let n = HAN.test(x[i]) ? Math.min(max, x.length - i) : 0;
      while (n > 0 && !read.has(x.slice(i, i + n))) n--;
      out += n ? read.get(x.slice(i, i + n)) : x[i];
      i += n || 1;
    }
    x = out;
  }
  return flat(x);
}

export function distance(a: string, b: string): number {
  if (Math.abs(a.length - b.length) > 2) return 9;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i), before: number[] = [];
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) cur[j] = Math.min(cur[j], before[j - 2] + 1);
    }
    before = prev; prev = cur;
  }
  return prev[b.length];
}

// ——— вежливая и простая речь ———
let plainOf: Map<string, string> | null = null;
/** Вежливые формы глаголов курса и их простые пары: たべます и たべる. */
function politeMap() {
  if (plainOf) return plainOf;
  plainOf = new Map();
  const put = (v: string) => {
    const f = (id: string) => form(v, 'v', id), i = flat(kana(f('masu')!)).slice(0, -2), nai = flat(kana(f('nai')!));
    plainOf!.set(`${i}ます`, flat(kana(v))); plainOf!.set(`${i}ました`, flat(kana(f('ta')!)));
    plainOf!.set(`${i}ません`, nai); plainOf!.set(`${i}ませんでした`, `${nai.slice(0, -1)}かった`);
    plainOf!.set(`${i}ましょう`, flat(kana(f('vol') ?? v)));
  };
  const seen = new Set<string>();
  const all = [...units.flatMap((u) => u.words), ...packs.flatMap((k) => k.words)].flatMap((w) => (w.k === 'v' ? [w.ja[0]] : []));
  for (const v of [...all, 'する', 'いる', 'ある', 'なる', 'くれる', 'もらう', 'あげる', 'みる', 'おく', 'しまう', 'できる']) {
    if (seen.has(v)) continue;
    seen.add(v); put(v);
    for (const id of ['pot', 'pass', 'caus']) { const d = bare(v) === 'ある' ? null : form(v, 'v', id); if (d) put(d); }
  }
  return plainOf;
}
/** Фраза без примет вежливости: по ней видно, что отличается только тон. */
function plain(x: string): string {
  let s = x.replace(/(よね|ね|よ|か|の)$/, '');
  const map = politeMap();
  for (let i = 0; i < s.length; i++) { const p = map.get(s.slice(i)); if (p) { s = s.slice(0, i) + p; break; } }
  return s.replace(/ではな/g, 'じゃな').replace(/じゃありません$/, 'じゃない').replace(/くありません$/, 'くない').replace(/でした$/, 'だった').replace(/([てで])い(る|た|ない|なかった)$/, '$1$2').replace(/んです$/, 'んだ').replace(/(です|だ)$/, '');
}
/** Равноправные варианты, которые не хочется перечислять в каждой фразе курса. */
const canon = (s: string) => s.replace(/^(わたくし|わたし|あたし)は(?=.)/, '').replace(/にっぽん/g, 'にほん').replace(/よい/g, 'いい').replace(/(?<=.)では(な|あり)/g, 'じゃ$1')
  .replace(/じゃありませんでした/g, 'じゃなかったです').replace(/じゃありません/g, 'じゃないです').replace(/くありませんでした/g, 'くなかったです').replace(/くありません/g, 'くないです')
  .replace(/(です|ます|ました|でした|ません)(けれども|けれど|けど)/g, '$1が');

const PART: Record<string, string> = { は: 'わ', へ: 'え', を: 'お', こんにちは: 'こんにちわ', こんばんは: 'こんばんわ', では: 'でわ', には: 'にわ', とは: 'とわ' };
/** Фраза так, как она звучит: частицы は и へ читаются «ва» и «э». */
const spoken = (m: string) => tokens(m).map((t) => { const k = flat(kana(t)); return PART[k] ?? k; }).join('');

const CHUNK = /^(は|が|を|に|で|へ|と|も|から|まで|には|では|とは|にも|でも|までに)$/;
const FREE = /^(今日|明日|昨日|毎日|毎朝|毎晩|今|今朝|今夜|先週|来週|今週|先月|来月|今月|週末|いつも|よく|ときどき|時々|たくさん|もう|まだ|一緒に)$/;
/** Части предложения до сказуемого: их порядок в японском свободный. */
function chunks(m: string): string[] | null {
  if (/[。、！？…].*\S/.test(m.replace(/[。！？…」]+$/, ''))) return null;
  const out: string[] = []; let cur = '';
  const t = tokens(m);
  t.forEach((x, i) => { cur += flat(kana(x)); const b = strip(bare(x)); if (i < t.length - 1 && ((cur !== flat(kana(x)) && CHUNK.test(b)) || (cur === flat(kana(x)) && FREE.test(b) && !CHUNK.test(strip(bare(t[i + 1] ?? '')))))) { out.push(cur); cur = ''; } });
  return out.length >= 2 && out.length <= 4 && cur ? [...out, cur] : null;
}
function reordered(x: string, m: string): boolean {
  const c = chunks(m);
  if (!c) return false;
  const last = c.pop()!;
  const go = (left: string[], at: string): boolean => (left.length ? left.some((p, i) => at.startsWith(p) && go(left.filter((_, j) => j !== i), at.slice(p.length))) : at === last);
  return go(c, x);
}

export type Note = 'spell' | 'typo' | 'order' | 'style' | 'tail';
export type Verdict = { ok: boolean; note?: Note };

/** Описку прощаем только внутри чтения слова: отличие в частице или окончании это уже другая мысль. */
function slip(x: string, m: string, y: string): boolean {
  if (y.length < 7 || distance(x, y) !== 1) return false;
  let i = 0; while (i < x.length && x[i] === y[i]) i++;
  let at = 0;
  for (const t of tokens(m)) for (const s of ruby(t)) {
    const k = flat(s.r ?? s.t), end = at + k.length;
    if (i >= at && i < end) return (!!s.r || /^[ァ-ヶー]+$/.test(strip(s.t))) && k.length > 2 && !lexicon().words.has(x.slice(at, end + x.length - y.length));
    at = end;
  }
  return false;
}

/** Ответ приходит и с клавиатуры, и готовым вариантом с разметкой: 高[たか]い и takai это одно и то же. */
export const entered = (s: string) => romaji(kana(s), true);

function compareOne(input: string, answer: string, strict: boolean): Verdict {
  const x = toKana(entered(input), answer), y = flat(kana(answer));
  if (!x) return { ok: false };
  if (x === y || unbar(x) === unbar(y)) return { ok: true };
  if (sound(x) === sound(y) || sound(x) === sound(spoken(answer))) return { ok: true, note: 'spell' };
  if (strict) return { ok: false };
  const a = canon(x), b = canon(y);
  if (unbar(a) === unbar(b)) return { ok: true };
  const many = tokens(answer).length > 1;
  if (many && a.replace(/(よね|ね|よ)$/, '') === b.replace(/(よね|ね|よ)$/, '')) return { ok: true, note: 'tail' };
  if (reordered(a, answer) || reordered(x, answer)) return { ok: true, note: 'order' };
  if (plain(a) === plain(b) && plain(a).length > 1) return { ok: true, note: 'style' };
  return slip(x, answer, y) ? { ok: true, note: 'typo' } : { ok: false };
}

export function check(input: string, answers: string[], strict = false): Verdict & { best: string } {
  let soft: (Verdict & { best: string }) | null = null;
  for (const ans of answers) {
    const v = compareOne(input, ans, strict);
    if (v.ok && !v.note) return { ok: true, best: ans };
    if (v.ok && !soft) soft = { ...v, best: ans };
  }
  if (soft || answers.length < 2) return soft ?? { ok: false, best: answers[0] };
  // Показываем тот правильный вариант, к которому был ближе ответ.
  const score = (m: string) => { const x = toKana(entered(input), m), y = flat(kana(m)); let n = 0; for (const t of tokens(m)) if (x.includes(flat(kana(t)))) n += kana(t).length; return n / Math.max(x.length, y.length); };
  return { ok: false, best: answers.reduce((a, b) => (score(b) > score(a) ? b : a)) };
}

// ——— речь ———
/** Доля узнанных слов для проверки речи. Телефон возвращает текст с иероглифами, поэтому сравниваем и знаки, и чтение. */
export function heard(said: string, target: string): { score: number; words: { w: string; hit: boolean }[] } {
  const x = sound(toKana(said, target));
  let at = 0, good = 0, all = 0;
  const words = tokens(target).map((w) => {
    const k = sound(flat(kana(w))), say = sound(PART[flat(kana(w))] ?? k);
    if (!k) return { w, hit: true };
    let i = x.indexOf(k, at), n = k.length;
    if (i < 0) { i = x.indexOf(say, at); n = say.length; }
    // Частицу, которой нет рядом, не засчитываем: иначе «が» нашлось бы где угодно.
    const hit = i >= 0 && (k.length > 1 || i - at <= 3);
    if (hit) { at = i + n; good += k.length; }
    all += k.length;
    return { w, hit };
  });
  return { score: all ? good / all : 0, words };
}

/** Формы слов курса для разбора ошибок: きいて это форма на て от 聞く. */
export type Parse = { dict: string; note: string };
let parses: Map<string, Parse[]> | null = null;
export function parseForm(k: string): Parse[] {
  if (!parses) {
    parses = new Map();
    const seen = new Set<string>();
    for (const w of [...units.flatMap((u) => u.words), ...packs.flatMap((p) => p.words)]) {
      if (!w.k || w.k === 's' || seen.has(w.ja[0])) continue;
      seen.add(w.ja[0]);
      for (const [f, note] of allForms(w.ja[0], w.k)) { const key = flat(kana(f)); if (key) parses.set(key, [...(parses.get(key) ?? []), { dict: w.ja[0], note }]); }
    }
  }
  return parses.get(k) ?? [];
}
