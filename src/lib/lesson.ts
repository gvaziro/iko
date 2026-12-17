import { flat, hira, kana, strip, tokens } from '../../shared/jp.js';
import { allForms } from '../../shared/verbs.js';
import { course, isPack, kanjiBy, packs, type Place, signBy, unitById, unitIndex, units, wordById } from './course';
import { bare, normalize, ruTokens } from './text';
import type { Card, Dict, Drill, Exercise, FormId, KanaRow, Kanji, LessonKind, Own, Pack, Pair, Phrase, Progress, Sign, Stage, Story, Talk, Unit, Word } from './types';
import { formById, verbBy, verbTask } from './verbs';

export const KINDS: { kind: LessonKind; title: string; about: string }[] = [
  { kind: 'words1', title: 'Новые слова', about: 'Первая половина слов темы' },
  { kind: 'words2', title: 'Ещё слова', about: 'Вторая половина и повтор первой' },
  { kind: 'kanji', title: 'Иероглифы', about: 'Смысл, чтение и порядок черт' },
  { kind: 'grammar', title: 'Грамматика', about: 'Правило и тренировка вперемешку со старым' },
  { kind: 'phrases', title: 'Фразы', about: 'Собираем и пишем предложения' },
  { kind: 'dialogue', title: 'Диалог', about: 'Слушаем, понимаем, отвечаем' },
  { kind: 'final', title: 'Беглость', about: 'Вспоминаем всё быстро и вслух' },
];
export const lessonId = (u: Unit, k: LessonKind) => `${u.id}:${k}`;

// ——— мелкие помощники ———
export function shuffle<T>(a: readonly T[]): T[] {
  const r = [...a];
  for (let i = r.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [r[i], r[j]] = [r[j], r[i]]; }
  return r;
}
const sample = <T,>(a: readonly T[], n: number) => shuffle(a).slice(0, n);
const uniq = <T,>(a: T[]) => [...new Set(a)];
let seq = 0;
const key = () => `e${++seq}`;
export const ruOf = (w: Word) => w.ru.join(', ');

const before = (u: Unit) => units.slice(0, unitIndex.get(u.id)!);
const half = (u: Unit) => Math.ceil(u.words.length / 2);

function around(from: Place): Word[] {
  if (isPack(from)) return [...shuffle(from.words), ...shuffle(packs.filter((k) => k !== from && k.group === from.group).flatMap((k) => k.words))];
  const i = unitIndex.get(from.id)!;
  return [...shuffle(from.words), ...shuffle(units.slice(Math.max(0, i - 3), i).flatMap((u) => u.words)), ...shuffle(units.slice(i + 1, i + 3).flatMap((u) => u.words))];
}
/** Неверные варианты: сперва из той же темы, потом из соседних, без совпадений по смыслу. */
function distractors(w: Word, side: 'ja' | 'ru', n: number, from: Place): string[] {
  const mine = new Set(w.ru.map(normalize));
  const ok = around(from).filter((x) => x.id !== w.id && !x.ru.some((r) => mine.has(normalize(r))) && flat(kana(x.ja[0])) !== flat(kana(w.ja[0])));
  // Та же часть речи отвлекает честнее, чем случайное слово.
  const same = ok.filter((x) => (x.k ?? 'n') === (w.k ?? 'n'));
  const list = [...same.slice(0, n), ...ok].map((x) => (side === 'ja' ? x.ja[0] : ruOf(x)));
  return uniq(list).filter((x) => x !== (side === 'ja' ? w.ja[0] : ruOf(w))).slice(0, n);
}

// ——— упражнения со словом ———
const intro = (w: Word): Exercise => ({ key: key(), t: 'intro', word: w });
function choice(w: Word, u: Place, dir: 'ja-ru' | 'ru-ja' | 'audio-ru'): Exercise {
  const side = dir === 'ru-ja' ? 'ja' : 'ru', answer = side === 'ja' ? w.ja[0] : ruOf(w);
  return { key: key(), card: w.id, t: 'choice', dir, prompt: dir === 'ru-ja' ? ruOf(w) : w.ja[0], say: w.ja[0], answer, options: shuffle([answer, ...distractors(w, side, 3, u)]) };
}
const typeWord = (w: Word): Exercise => ({ key: key(), card: w.id, t: 'type', prompt: ruOf(w) + (w.note ? ` (${w.note})` : ''), answers: w.ja });

// ——— слово внутри фразы ———
const shapes = new Map<string, Set<string>>();
/** Все виды слова без чтений: 食べる, 食べます, 食べて… */
function shapesOf(w: Word): Set<string> {
  let s = shapes.get(w.id);
  if (!s) shapes.set(w.id, (s = new Set(w.ja.flatMap((m) => (w.k && w.k !== 's' ? [...allForms(m, w.k).keys()] : [m])).map((m) => strip(bare(m))))));
  return s;
}
/** Номер куска фразы, в котором стоит слово. Слова из нескольких частей не ищем. */
const placeOf = (m: string, w: Word) => { const s = shapesOf(w); return tokens(m).findIndex((t) => s.has(strip(bare(t)))); };
export const phraseHas = (p: Phrase, w: Word) => placeOf(p.ja[0], w) >= 0;

const PARTICLE = /^(は|が|を|に|へ|で|と|も|の|や|から|まで|より|か|ね|よ|です|だ|でした|だった)$/;
const MARKS = /[。、！？…「」]/g;
/** Плитки: слова по одному, а в длинной фразе частицы приклеены к словам, иначе плиток слишком много. */
export function tiles(m: string): string[] {
  const out = tokens(m).map((t) => t.replace(MARKS, '')).filter(Boolean);
  for (let i = out.length - 1; i > 0 && out.length > 9; i--) if (PARTICLE.test(out[i])) out.splice(i - 1, 2, `${out[i - 1]} ${out[i]}`);
  return out;
}
function build(p: Phrase, u: { phrases: Phrase[] }, dir: 'ru-ja' | 'audio-ja' | 'ja-ru', card?: string): Exercise {
  const toRu = dir === 'ja-ru', cut = (x: Phrase) => (toRu ? ruTokens(x.ru) : tiles(x.ja[0]));
  const right = cut(p), have = new Set(right.map((t) => bare(t).toLowerCase()));
  const extra = uniq(shuffle(u.phrases.filter((x) => x !== p).flatMap(cut))).filter((t) => !have.has(bare(t).toLowerCase()) && (!toRu || t.length > 1));
  const n = Math.min(4, Math.max(2, 9 - right.length));
  return { key: key(), card, t: 'build', dir, prompt: toRu ? p.ja[0] : p.ru, say: p.ja[0], answers: toRu ? [p.ru] : p.ja, tiles: shuffle([...right, ...extra.slice(0, n)]) };
}
const typePhrase = (p: Phrase, card?: string): Exercise => ({ key: key(), card, t: 'type', prompt: p.ru, answers: p.ja });
const dictation = (p: Phrase, card?: string): Exercise => ({ key: key(), card, t: 'dictation', answers: [p.ja[0]], ru: p.ru });
const speak = (p: Pair): Exercise => ({ key: key(), t: 'speak', ja: p.ja, ru: p.ru });
const pair = (p: Phrase): Pair => ({ ja: p.ja[0], ru: p.ru });

/** Пропуск в знакомой фразе: слово вспоминается в контексте, а не само по себе. */
function cloze(p: Phrase, w: Word, u: Unit, typed: boolean): Exercise | null {
  const list = tokens(p.ja[0]), i = placeOf(p.ja[0], w);
  if (i < 0) return null;
  const word = list[i].replace(MARKS, ''), text = list.map((t, j) => (j === i ? t.replace(word, '___') : t)).join(' ');
  const near = [u, ...before(u).slice(-2).reverse()], pool: string[] = [];
  for (const x of near) for (const o of shuffle(x.words)) if (o.id !== w.id && (o.k ?? 'n') === (w.k ?? 'n')) pool.push(o.ja[0]);
  const same = (x: string, y: string) => flat(kana(x)) === flat(kana(y));
  const wrong = uniq(pool).filter((x) => !same(x, word) && !same(x, w.ja[0])).slice(0, 2);
  // Если во фразе форма изменена, выбор из словарных форм был бы подсказкой: такое слово только пишем.
  if (!typed && (wrong.length < 2 || word !== w.ja[0])) return null;
  return { key: key(), card: w.id, t: 'gap', label: 'Вставь слово', text, ru: p.ru, options: shuffle([word, ...wrong]), answer: word, typed, say: p.ja[0], ...(typed ? { hint: ruOf(w) } : {}) };
}
const drill = (d: Drill, u: Unit, typed: boolean): Exercise => ({ key: key(), card: `g:${u.id}`, t: 'gap', label: 'Выбери форму', text: d.text, ru: d.ru, hint: d.hint, options: shuffle(d.options), answer: d.options[0], also: d.also, typed, say: d.text.replace('___', d.options[0]) });

/** Фразы, в которых меньше всего незнакомых слов, идут первыми. */
function easiest(u: Unit, introduced: Word[], n: number): Phrase[] {
  const seen = new Set<string>(), add = (m: string) => tokens(m).forEach((t) => seen.add(strip(bare(t))));
  for (const x of before(u)) { x.words.forEach((w) => w.ja.forEach(add)); x.phrases.forEach((p) => p.ja.forEach(add)); }
  for (const w of introduced) shapesOf(w).forEach((s) => seen.add(s));
  return u.phrases.map((p) => {
    const t = tokens(p.ja[0]).map((x) => strip(bare(x))).filter(Boolean);
    return { p, cost: t.filter((x) => !seen.has(x) && !PARTICLE.test(x)).length + t.length * 0.08 - (introduced.some((w) => phraseHas(p, w)) ? 1 : 0) };
  }).sort((a, b) => a.cost - b.cost).slice(0, n).map((x) => x.p);
}

/** Старые темы подмешиваются: недавние чаще, но и далёкие попадаются. */
function olderDrills(u: Unit, n: number): Exercise[] {
  const prev = before(u);
  const pick = uniq([...sample(prev.slice(-3), 2), ...sample(prev, n)]).slice(0, n);
  return pick.map((x) => drill(sample(x.drills, 1)[0], x, unitIndex.get(u.id)! - unitIndex.get(x.id)! > 3));
}

function wordsLesson(u: Unit, part: 0 | 1): Exercise[] {
  const h = half(u), now = part ? u.words.slice(h) : u.words.slice(0, h);
  const out: Exercise[] = [];
  if (part) for (const w of sample(u.words.slice(0, h), 3)) out.push(typeWord(w));
  for (let i = 0; i < now.length; i += 3) {
    const chunk = now.slice(i, i + 3);
    chunk.forEach((w) => out.push(intro(w)));
    shuffle(chunk).forEach((w, j) => out.push(choice(w, u, j % 2 ? 'audio-ru' : 'ja-ru')));
    // Возврат к предыдущей тройке: первое вспоминание с небольшим промежутком.
    if (i >= 3) out.push(choice(now[i - 3 + Math.floor(Math.random() * 3)], u, 'ru-ja'));
  }
  out.push(match(now, u));
  const ph = easiest(u, part ? u.words : now, 4);
  if (ph[0]) out.push(build(ph[0], u, 'ja-ru'));
  shuffle(now).slice(0, 5).forEach((w) => out.push(typeWord(w)));
  if (ph[1]) out.push(build(ph[1], u, 'ru-ja'));
  if (ph[2]) out.push(build(ph[2], u, 'audio-ja'));
  if (ph[0]) out.push(speak(pair(ph[0])));
  return out;
}
function match(words: Word[], u: Place): Exercise {
  const pairs: Pair[] = [];
  for (const w of [...shuffle(words), ...shuffle(u.words)]) {
    const p = { ja: w.ja[0], ru: ruOf(w) };
    if (pairs.length < 5 && !pairs.some((x) => x.ja === p.ja || x.ru === p.ru)) pairs.push(p);
  }
  return { key: key(), t: 'match', pairs };
}

// ——— иероглифы ———
export const kanjiCard = (k: Kanji) => `k:${k.k}`;
/** Похожие знаки отвлекают лучше случайных: их и правда путают. */
const LOOK = ['人入八', '日目白百自見', '本木休体未末', '大太犬天夫', '土士上工', '千干牛午半年', '右石左名古', '間問聞開閉', '待持時特寺', '読話語試説記', '飲飯館食', '会今合冷', '学字子', '小少水', '先生失', '前止歩', '雨電雪', '買貸質', '店広度', '東車重', '思息悪', '親新', '朝明', '町男界', '道週近遠通送', '話活', '高京', '安字室', '員買', '住注主', '使便働', '教数', '番町米', '旅族', '知短', '始好妹姉', '泳海', '顔頭題', '終紙', '牛物'];
const look = (k: string) => LOOK.filter((g) => g.includes(k)).flatMap((g) => [...g]).filter((x) => x !== k && kanjiBy.has(x));
function kanjiNear(k: Kanji): Kanji[] {
  const { unit } = kanjiBy.get(k.k)!, i = unitIndex.get(unit.id)!;
  const near = [...look(k.k).map((x) => kanjiBy.get(x)!.kanji), ...shuffle(unit.kanji), ...shuffle(units.slice(Math.max(0, i - 2), i + 2).flatMap((u) => u.kanji))];
  return uniq(near).filter((x) => x.k !== k.k && x.ru !== k.ru);
}
export const readKanji = (k: Kanji) => [...k.on, ...k.kun].join('、');
function kanjiMeaning(k: Kanji, back: boolean): Exercise {
  const near = kanjiNear(k).slice(0, 3), side = (x: Kanji) => (back ? x.k : x.ru);
  return { key: key(), card: kanjiCard(k), t: 'choice', dir: back ? 'ru-ja' : 'ja-ru', label: back ? 'Какой это иероглиф?' : 'Что значит этот иероглиф?', prompt: back ? k.ru : k.k, say: k.words[0].ja, answer: side(k), options: shuffle([side(k), ...near.map(side)]), raw: true, big: back };
}
/** Чтение слова: отвлекают чтения других слов похожей длины. */
function kanjiReading(k: Kanji, w: Pair): Exercise {
  const answer = kana(w.ja), far = (x: string) => Math.abs(x.length - answer.length);
  const others = uniq(kanjiNear(k).flatMap((x) => x.words).map((x) => kana(x.ja))).sort((a, b) => far(a) - far(b));
  const wrong = uniq([...k.words.map((x) => kana(x.ja)), ...others]).filter((x) => x !== answer).slice(0, 3);
  return { key: key(), card: kanjiCard(k), t: 'choice', dir: 'ja-ja', label: 'Как это читается?', prompt: w.ja, say: w.ja, answer, options: shuffle([answer, ...wrong]), raw: true };
}
const kanjiType = (k: Kanji, w: Pair): Exercise => ({ key: key(), card: kanjiCard(k), t: 'type', prompt: w.ja, answers: [w.ja], strict: true, read: w.ru });
const write = (k: Kanji, guided = false): Exercise => ({ key: key(), card: kanjiCard(k), t: 'write', char: k.k, ru: k.ru, read: readKanji(k), say: k.words[0].ja, guided });

function kanjiLesson(u: Unit): Exercise[] {
  const out: Exercise[] = [], order = u.kanji;
  for (let i = 0; i < order.length; i += 3) {
    const now = order.slice(i, i + 3);
    now.forEach((k) => out.push({ key: key(), t: 'kanji', kanji: k }, write(k, true)));
    shuffle(now).forEach((k, j) => out.push(kanjiMeaning(k, j % 2 === 1)));
    sample(now, 2).forEach((k) => out.push(kanjiReading(k, sample(k.words, 1)[0])));
  }
  const pairs: Pair[] = [];
  for (const w of shuffle(order.flatMap((k) => k.words))) if (pairs.length < 5 && !pairs.some((x) => x.ja === w.ja || x.ru === w.ru)) pairs.push(w);
  out.push({ key: key(), t: 'match', pairs, raw: true });
  const rest = shuffle(order);
  rest.slice(0, 3).forEach((k) => out.push(write(k)));
  rest.slice(0, 4).forEach((k) => out.push(kanjiType(k, k.words[0])));
  return out;
}

// ——— азбуки ———
export const signCard = (s: Sign) => `n:${s.k}`;
export const rowId = (r: KanaRow) => `kana:${r.id}`;
const LOOKKANA = ['あおめぬ', 'いりこ', 'きさちら', 'くへし', 'けはほに', 'たなに', 'つしう', 'ねれわ', 'のめぬ', 'まもほ', 'るろ', 'すむ', 'そて', 'やゆか', 'シツソン', 'クケワウタ', 'アマヌス', 'コユロ', 'チテ', 'ナメ', 'ノソフ', 'ラフヲ', 'ルレ', 'セヤ', 'ホオ', 'カヤ', 'ニミ', 'ハヘ', 'ヒセ', 'エユ'];
const long = (s: Sign) => s.k.length > 1;
function signNear(s: Sign): Sign[] {
  const { row } = signBy.get(s.k)!, alike = LOOKKANA.filter((g) => g.includes(s.k)).flatMap((g) => [...g]);
  const all = course.kana.filter((r) => r.set === row.set).flatMap((r) => r.signs).filter((x) => long(x) === long(s));
  const list = [...shuffle(alike).map((x) => signBy.get(x)!.sign), ...shuffle(row.signs.filter((x) => long(x) === long(s))), ...shuffle(all)], out: Sign[] = [];
  for (const x of list) if (out.length < 3 && x.r !== s.r && !out.some((y) => y.r === x.r)) out.push(x);
  return out;
}
export function signTask(s: Sign, dir: 'look' | 'hear'): Exercise {
  const near = signNear(s);
  return dir === 'look' ? { key: key(), card: signCard(s), t: 'choice', dir: 'ja-ja', label: 'Как это читается?', prompt: s.k, say: s.k, answer: s.r, options: shuffle([s.r, ...near.map((x) => x.r)]), latin: true, raw: true }
    : { key: key(), card: signCard(s), t: 'choice', dir: 'audio-ja', label: 'Какой знак ты слышишь?', prompt: s.r, say: s.k, answer: s.k, options: shuffle([s.k, ...near.map((x) => x.k)]), raw: true, big: true };
}
/** Слова курса, которые уже можно прочитать: все их знаки знакомы. */
function readable(r: KanaRow): (Pair & { say: string })[] {
  const rows = course.kana.slice(0, course.kana.indexOf(r) + 1).filter((x) => x.set === r.set);
  const have = new Set([...rows.flatMap((x) => x.signs.map((s) => s.k)), ...(r.set === 'kata' ? ['ー', 'ッ'] : ['っ'])]);
  const now = new Set(r.signs.map((s) => s.k)), out: (Pair & { say: string })[] = [];
  for (const { word } of wordById.values()) {
    const k = strip(kana(word.ja[0]));
    if (!(r.set === 'kata' ? /^[ァ-ヶー]{2,7}$/ : /^[ぁ-ん]{2,7}$/).test(k)) continue;
    const signs = k.match(/.[ゃゅょャュョ]|./g)!;
    if (signs.every((s) => have.has(s)) && signs.some((s) => now.has(s))) out.push({ ja: k, ru: ruOf(word), say: word.ja[0] });
  }
  return out;
}
const writeSign = (s: Sign, guided: boolean): Exercise => ({ key: key(), card: signCard(s), t: 'write', char: s.k, ru: s.r, read: '', say: s.k, guided });
export function makeKana(r: KanaRow): Exercise[] {
  const out: Exercise[] = [];
  for (let i = 0; i < r.signs.length; i += 3) {
    const now = r.signs.slice(i, i + 3);
    now.forEach((s) => { out.push({ key: key(), t: 'sign', sign: s }); if (!long(s)) out.push(writeSign(s, true)); });
    shuffle(now).forEach((s, j) => out.push(signTask(s, j % 2 ? 'hear' : 'look')));
  }
  shuffle(r.signs).forEach((s, j) => out.push(signTask(s, j % 2 ? 'look' : 'hear')));
  sample(r.signs.filter((s) => !long(s)), 2).forEach((s) => out.push(writeSign(s, false)));
  sample(readable(r), 4).forEach((w) => out.push({ key: key(), t: 'type', prompt: w.ja, answers: [w.ja], strict: true, read: w.ru, say: w.say }));
  return out;
}

// ——— остальные уроки темы ———
function grammarLesson(u: Unit): Exercise[] {
  const d = shuffle(u.drills), ph = shuffle(u.phrases);
  return [
    { key: key(), t: 'tip', unit: u },
    ...d.slice(0, 4).map((x) => drill(x, u, false)),
    build(ph[0], u, 'ru-ja'),
    ...mix(d.slice(4).map((x) => drill(x, u, true)), olderDrills(u, 3)),
    build(ph[1], u, 'audio-ja'),
    typePhrase(ph[2]),
  ];
}
function mix<T>(a: T[], b: T[]): T[] {
  const out: T[] = [];
  for (let i = 0; i < Math.max(a.length, b.length); i++) { if (a[i]) out.push(a[i]); if (b[i]) out.push(b[i]); }
  return out;
}

function phrasesLesson(u: Unit): Exercise[] {
  const ph = shuffle(u.phrases);
  const old = before(u).slice(-6).flatMap((x) => x.phrases.map((p) => ({ p, x })));
  const gaps = shuffle(u.words).flatMap((w) => { const p = u.phrases.find((q) => phraseHas(q, w)); const g = p && cloze(p, w, u, false); return g ? [g] : []; }).slice(0, 2);
  const rest = sample(old, 2);
  return [
    build(ph[0], u, 'ja-ru'), build(ph[1], u, 'ru-ja'), gaps[0], build(ph[2], u, 'audio-ja'), speak(pair(ph[1])),
    rest[0] && build(rest[0].p, rest[0].x, 'ru-ja'), build(ph[3], u, 'ru-ja'), gaps[1], typePhrase(ph[4]), dictation(ph[5]),
    rest[1] && typePhrase(rest[1].p), typePhrase(ph[6]), dictation(ph[7]), speak(pair(ph[4])),
  ].filter((x): x is Exercise => !!x);
}

function dialogueLesson(u: Unit): Exercise[] {
  const L = u.dialogue.lines;
  // Роль: отвечаем за вторую собеседницу, вариант выбираем из реплик этого же диалога.
  const turns = L.map((_, i) => i).filter((i) => i > 0 && L[i].who !== L[i - 1].who);
  const replies = sample(turns, 3).sort((a, b) => a - b).map((i): Exercise => ({
    key: key(), t: 'reply', before: L.slice(Math.max(0, i - 2), i), line: L[i],
    options: shuffle([L[i].ja, ...sample(L.filter((_, j) => j !== i && Math.abs(j - i) > 1).map((l) => l.ja), 2)]),
  }));
  const asPhrase = (i: number): Phrase => ({ id: `${u.id}l${i}`, ja: [L[i].ja], ru: L[i].ru });
  const short = L.map((_, i) => i).filter((i) => { const n = tokens(L[i].ja).length; return n >= 3 && n <= 11; });
  const s = sample(short, 3);
  return [
    { key: key(), t: 'story', unit: u },
    ...u.quiz.map((q): Exercise => ({ key: key(), t: 'quiz', q: q.q, answer: q.options[0], options: shuffle(q.options), unit: u })),
    ...replies,
    ...(s[0] !== undefined ? [build(asPhrase(s[0]), u, 'audio-ja')] : []),
    ...(s[1] !== undefined ? [build(asPhrase(s[1]), u, 'ru-ja')] : []),
    ...s.slice(0, 2).map((i) => speak(L[i])),
  ];
}

export function speedItems(pool: { word: Word; place: Place }[], n = 40) {
  const list = shuffle(pool);
  while (list.length && list.length < n) list.push(...shuffle(pool));
  return list.slice(0, n).map(({ word, place }) => ({ ja: word.ja[0], ru: ruOf(word), wrong: distractors(word, 'ru', 2, place), card: word.id }));
}

function finalLesson(u: Unit): Exercise[] {
  const ph = shuffle(u.phrases), d = shuffle(u.drills), k = shuffle(u.kanji);
  const pool = [...before(u).slice(-2), u].flatMap((x) => x.words.map((word) => ({ word, place: x })));
  return [
    ...shuffle(u.words).slice(0, 4).map(typeWord), kanjiType(k[0], k[0].words[0]),
    typePhrase(ph[0]), drill(d[0], u, true), dictation(ph[1]), drill(d[1], u, true), speak(pair(ph[2])),
    typePhrase(ph[2]), kanjiType(k[1], k[1].words.at(-1)!), ...olderDrills(u, 2), dictation(ph[3]), typePhrase(ph[4]), speak(pair(ph[0])),
    { key: key(), t: 'speed', items: speedItems(pool) },
  ];
}

// ——— наборы слов ———
export const PARTS = [0, 1, 2];
export const partId = (k: Pack, part: number) => `${k.id}:${part + 1}`;
export const partWords = (k: Pack, part: number) => k.words.slice(Math.round((k.words.length * part) / 3), Math.round((k.words.length * (part + 1)) / 3));
const example = (w: Word): Phrase => ({ id: w.id, ja: [w.ex!.ja], ru: w.ex!.ru });
/** Слово в том виде, в каком оно стоит в примере. */
export const inExample = (w: Word) => { const [from, len] = w.ex!.at; return w.ex!.ja.slice(from, from + len); };
/** Форма в примере совпадает со словарной, её честно просить вписать с первых дней. */
const sameForm = (w: Word) => w.ja.some((x) => bare(x) === bare(inExample(w)));

function gapIn(w: Word, k: Pack, typed: boolean): Exercise {
  const { ja, ru, at: [from, len] } = w.ex!, answer = inExample(w), kind = (x: Word) => x.k ?? 'n';
  const rest = shuffle(k.words.filter((x) => x !== w && flat(kana(inExample(x))) !== flat(kana(answer))));
  const wrong = [...rest.filter((x) => kind(x) === kind(w)), ...rest.filter((x) => kind(x) !== kind(w))].slice(0, 2);
  return {
    key: key(), card: w.id, t: 'gap', label: 'Вставь слово', text: `${ja.slice(0, from)}___${ja.slice(from + len)}`, ru, typed, say: ja, answer,
    options: shuffle([answer, ...wrong.map(inExample)]), mean: Object.fromEntries(wrong.map((x) => [inExample(x), `${bare(x.ja[0])} значит «${ruOf(x)}».`])), ...(typed ? { hint: ruOf(w) } : {}),
  };
}

/** Часть набора: восемь слов. Сначала в лицо, потом в предложении, в конце по памяти. */
export function makePack(k: Pack, part: number): Exercise[] {
  const now = partWords(k, part), was = k.words.slice(0, k.words.indexOf(now[0]));
  const out: Exercise[] = sample(was, 3).map(typeWord);
  for (let i = 0; i < now.length; i += 4) {
    const chunk = now.slice(i, i + 4);
    chunk.forEach((w) => out.push({ key: key(), t: 'intro', word: w, skippable: true }));
    shuffle(chunk).forEach((w, j) => out.push(choice(w, k, j % 2 ? 'audio-ru' : 'ja-ru')));
    if (i) sample(now.slice(0, i), 2).forEach((w) => out.push(choice(w, k, 'ru-ja')));
  }
  const order = shuffle(now), phrases = k.words.map(example);
  out.push(match(now, k));
  order.slice(0, 4).forEach((w) => out.push(gapIn(w, k, false)));
  order.slice(4).forEach((w) => out.push(typeWord(w)));
  const fit = order.filter((w) => tokens(w.ex!.ja).length >= 3);
  if (fit[0]) out.push(build(example(fit[0]), { phrases }, 'ru-ja', fit[0].id));
  order.slice(0, 2).forEach((w) => out.push(sameForm(w) ? gapIn(w, k, true) : typeWord(w)));
  if (fit[1]) out.push(speak(fit[1].ex!));
  return out;
}

/** Повторение слова из набора: контекстом всегда служит его собственный пример. */
function packTask(w: Word, k: Pack, s: number): Exercise {
  const r = Math.random(), phrases = k.words.map(example), fits = tokens(w.ex!.ja).length >= 3;
  if (s < 4) return r < 0.3 ? choice(w, k, 'ru-ja') : r < 0.55 ? choice(w, k, 'audio-ru') : r < 0.8 ? gapIn(w, k, false) : typeWord(w);
  if (s < 15) return r < 0.25 && fits ? build(example(w), { phrases }, r < 0.12 ? 'audio-ja' : 'ru-ja', w.id) : r < 0.6 ? gapIn(w, k, sameForm(w)) : typeWord(w);
  return r < 0.2 && fits ? dictation(example(w), w.id) : r < 0.55 ? gapIn(w, k, true) : typeWord(w);
}

export function makeLesson(u: Unit, kind: LessonKind): Exercise[] {
  switch (kind) {
    case 'words1': return wordsLesson(u, 0);
    case 'words2': return wordsLesson(u, 1);
    case 'kanji': return kanjiLesson(u);
    case 'grammar': return grammarLesson(u);
    case 'phrases': return phrasesLesson(u);
    case 'dialogue': return dialogueLesson(u);
    case 'final': return finalLesson(u);
  }
}

/** Карточки, которые появляются в повторении после урока. */
export function lessonCards(u: Unit, kind: LessonKind): string[] {
  const h = half(u);
  if (kind === 'words1') return u.words.slice(0, h).map((w) => w.id);
  if (kind === 'words2') return u.words.slice(h).map((w) => w.id);
  if (kind === 'kanji') return u.kanji.map(kanjiCard);
  if (kind === 'grammar') return [`g:${u.id}`];
  return [];
}
/** Всё, что даёт тема: нужно, когда её засчитывают без прохождения. */
export const unitCards = (u: Unit) => [...u.words.map((w) => w.id), ...u.kanji.map(kanjiCard), `g:${u.id}`];

/** Повторение: чем прочнее слово, тем труднее задание. */
export function reviewFor(id: string, c: Card | undefined, p: Progress): Exercise[] {
  const s = c?.s ?? 0, r = Math.random();
  if (id.startsWith('g:')) {
    const u = unitById.get(id.slice(2));
    return u ? sample(u.drills, 2).map((d, i) => drill(d, u, i === 1 || s > 10)) : [];
  }
  if (id.startsWith('v:')) {
    const [, dict, form] = id.split(':'), v = verbBy.get(dict);
    return v && formById.has(form as FormId) && v.forms.includes(form as FormId) ? [verbTask(v, form as FormId, s >= 3)] : [];
  }
  if (id.startsWith('k:')) {
    const k = kanjiBy.get(id.slice(2))?.kanji;
    if (!k) return [];
    const w = sample(k.words, 1)[0];
    if (s < 4) return [r < 0.3 ? kanjiMeaning(k, false) : r < 0.6 ? kanjiMeaning(k, true) : kanjiReading(k, w)];
    return [p.settings.write && r < 0.35 ? write(k) : r < 0.5 ? kanjiMeaning(k, true) : kanjiType(k, w)];
  }
  if (id.startsWith('n:')) {
    const x = signBy.get(id.slice(2))?.sign;
    return x ? [p.settings.write && !long(x) && s >= 4 && r < 0.35 ? writeSign(x, false) : signTask(x, r < 0.65 ? 'look' : 'hear')] : [];
  }
  if (id.startsWith('m:')) return ownTasks(id, c, p);
  const hit = wordById.get(id);
  if (!hit) return []; // слово убрали из курса
  const { word: w, place: u } = hit;
  if (isPack(u)) return [packTask(w, u, s)];
  // Контекст берём только из тем, до которых ученица уже дошла.
  const ctx = units.filter((x) => x === u || p.lessons[`${x.id}:phrases`]).flatMap((x) => x.phrases).filter((q) => phraseHas(q, w));
  const phrase = sample(ctx, 1)[0];
  if (s < 4) return [r < 0.35 ? choice(w, u, 'ru-ja') : r < 0.65 ? choice(w, u, 'audio-ru') : typeWord(w)];
  if (phrase && s < 15) return [(r < 0.5 && cloze(phrase, w, u, r < 0.25)) || (r < 0.75 ? build(phrase, u, r < 0.6 ? 'audio-ja' : 'ru-ja', w.id) : typeWord(w))];
  if (phrase && r < 0.55) return [r < 0.2 ? dictation(phrase, w.id) : r < 0.4 ? typePhrase(phrase, w.id) : cloze(phrase, w, u, true) ?? typeWord(w)];
  return [typeWord(w)];
}
/** Своё слово: сначала узнать, потом вспомнить. Если оно взято из истории, вставляем его в то же предложение. */
function ownTasks(id: string, c: Card | undefined, p: Progress): Exercise[] {
  const o = p.own[id];
  if (!o || o.del) return [];
  const s = c?.s ?? 0, r = Math.random();
  if (o.ctx && s >= 3 && r < 0.5) {
    const list = tokens(o.ctx), i = list.findIndex((t) => strip(bare(t)) === strip(bare(o.ja)));
    if (i >= 0) { const word = list[i].replace(MARKS, ''); return [{ key: key(), card: id, t: 'gap', label: 'Вставь слово', text: list.map((t, j) => (j === i ? t.replace(word, '___') : t)).join(' '), ru: o.ru, options: [word], answer: word, typed: true, say: o.ctx }]; }
  }
  if (s < 3 && r < 0.6) {
    const back = r < 0.3, side = (x: Own) => (back ? x.ja : x.ru);
    const others = [...shuffle(Object.values(p.own).filter((x) => !x.del)), ...shuffle(units[0].words).map((w) => ({ ja: w.ja[0], ru: ruOf(w), t: 0 }))];
    const wrong = uniq(others.filter((x) => bare(x.ja) !== bare(o.ja) && normalize(x.ru) !== normalize(o.ru)).map(side)).slice(0, 3);
    return [{ key: key(), card: id, t: 'choice', dir: back ? 'ru-ja' : 'ja-ru', prompt: back ? o.ru : o.ja, say: o.ja, answer: side(o), options: shuffle([side(o), ...wrong]) }];
  }
  return [{ key: key(), card: id, t: 'type', prompt: o.ru, answers: [o.ja] }];
}
export const makeReview = (ids: string[], p: Progress) => shuffle(ids).flatMap((id) => reviewFor(id, p.cards[id], p));

// ——— истории и роли ———
export const storyId = (s: Story) => `${s.id}:read`;
export const makeStory = (s: Story): Exercise[] => [
  { key: key(), t: 'read', story: s },
  ...s.quiz.map((q): Exercise => ({ key: key(), t: 'quiz', q: q.q, answer: q.options[0], options: shuffle(q.options), story: s })),
];
/** Один и тот же диалог три раза, подсказок каждый раз меньше. */
export const makeRole = (unit: Unit, who: string): Exercise[] => [1, 2, 3].map((round) => ({ key: key(), t: 'role', unit, who, round }));
export const makeTalk = (talk: Talk): Exercise[] => [{ key: key(), t: 'talk', talk }];

const noCard = (e: Exercise): Exercise => ({ ...e, card: undefined });
/** Экзамен этапа: по три задания из каждой темы, без подсказок. */
export function makeStageTest(s: Stage): Exercise[] {
  return shuffle(s.units.flatMap((u) => {
    const d = sample(u.drills, 1)[0], p = sample(u.phrases.filter((x) => tokens(x.ja[0]).length >= 3), 1)[0], w = sample(u.words, 1)[0];
    return [drill(d, u, false), build(p, u, Math.random() < 0.5 ? 'ru-ja' : 'audio-ja'), choice(w, u, 'ru-ja')];
  })).map(noCard);
}
export type Probe = Extract<Exercise, { t: 'choice' | 'gap' }>;
/** Проба темы при знакомстве: слово, два задания на грамматику, фраза на слух и чтение иероглифов. */
export function makeProbe(u: Unit): Probe[] {
  const k = sample(u.kanji, 1)[0], [d1, d2] = sample(u.drills, 2), ph = sample(u.phrases, 1)[0];
  const wrong = sample(u.phrases.filter((x) => x !== ph), 2).map((x) => x.ru);
  return [choice(sample(u.words, 1)[0], u, 'ja-ru'), drill(d1, u, false),
    { key: key(), t: 'choice', dir: 'audio-ru', label: 'Что ты слышишь?', prompt: ph.ja[0], say: ph.ja[0], answer: ph.ru, options: shuffle([ph.ru, ...wrong]) } as Exercise,
    drill(d2, u, false), kanjiReading(k, k.words[0])].map(noCard) as Probe[];
}

/** Фразы для тренировки речи: из пройденного, иначе из первой темы. */
export function makeSpeaking(p: Progress, n = 10): Exercise[] {
  const done = units.filter((u) => p.lessons[`${u.id}:words1`] || p.skipped[u.id]);
  return sample((done.length ? done : units.slice(0, 1)).flatMap((u) => u.phrases), n).map((x) => speak(pair(x)));
}

export const allAudioOf = (u: Unit): string[] => uniq([
  ...u.words.map((w) => w.ja[0]), ...u.kanji.flatMap((k) => k.words.map((w) => w.ja)), ...u.phrases.map((p) => p.ja[0]), ...u.dialogue.lines.map((l) => l.ja),
  ...u.drills.map((d) => d.text.replace('___', d.options[0])),
  ...u.tip.body.flatMap((l) => [...l.matchAll(/\{([^}]+)\}/g)].map((m) => m[1])),
]);
export const storyAudio = () => course.stories.flatMap((s) => s.lines.map((l) => l.ja));
export const packAudio = () => packs.flatMap((k) => k.words.flatMap((w) => [w.ja[0], w.ex!.ja]));
export const talkAudio = () => course.talks.flatMap((t) => [...t.points, ...t.useful].map((x) => x.ja));
export const wardrobeAudio = () => [...course.wardrobe.sets, ...course.wardrobe.items, ...course.wardrobe.says].map((x) => x.ja);
export const tripAudio = () => course.trip.flatMap((s) => [s.name, s.ja]);
export const kanaAudio = () => course.kana.flatMap((r) => r.signs.map((s) => s.k));
/** Пары звуков записаны тремя голосами. */
export const VOICES = [0, 1, 2];
export const soundAudio = () => uniq(course.sounds.flatMap((g) => g.pairs.flatMap((p) => [p[0], p[2]])).flatMap((m) => VOICES.map((v) => `${m}#${v}`)));
/** Для поиска в справочнике: без чтений, знаков и разницы между азбуками. */
export const plain = (s: string) => hira(strip(bare(s)));

/** Что значит слово текста, которого коснулись. */
export function tapWord(dict: Dict, token: string): { ru: string; word?: Word } | null {
  const d = dict[strip(bare(token))];
  return d ? { ru: d[0], word: d[1] ? wordById.get(d[1])?.word : undefined } : null;
}
