// Собирает content/*.txt в src/generated/course.json и список фраз для озвучки.
// node scripts/build-course.mjs                       собрать всё
// node scripts/build-course.mjs --draft               собрать, даже если есть ошибки
// node scripts/build-course.mjs --check файл [файл]   только проверить эти файлы, ничего не записывая
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { audioKey } from '../shared/hash.js';
import { bare, kana, ruby, strip, tight, tokens, wordKey } from '../shared/jp.js';
import { allForms, FORMS, form, group } from '../shared/verbs.js';

const only = process.argv[2] === '--check' ? process.argv.slice(3).map((f) => f.replace(/\\/g, '/').split('/').at(-1)) : null;
const errors = [];
const fail = (where, msg) => { const s = `${where}: ${msg}`; if (!errors.includes(s)) errors.push(s); };
const read = (f) => (existsSync(`content/${f}`) ? readFileSync(`content/${f}`, 'utf8').split(/\r?\n/).map((raw, i) => ({ line: raw.trim(), at: `${f}:${i + 1}` })).filter((x) => x.line) : []);
const splitAlt = (s) => s.split(' / ').map((x) => x.trim()).filter(Boolean);
const semi = (s) => s.split(';').map((x) => x.trim()).filter(Boolean);
const cutEq = (s) => { const i = s.lastIndexOf(' = '); return i < 0 ? null : [s.slice(0, i).trim(), s.slice(i + 3).trim()]; };

// ——— проверка разметки ———
const KANJI = /[一-鿿々]/;
/** Японский текст: у каждого иероглифа есть чтение, слова разделены пробелами, знаки полной ширины. */
function ja(m, at, { word = false } = {}) {
  const rest = m.replace(/([0-9０-９一-鿿々〆]+)\[([ぁ-ゖァ-ヺー]+)\]/g, '');
  if (KANJI.test(rest)) fail(at, `нет чтения у иероглифа «${rest.match(/[一-鿿々]+/)[0]}» в «${m}»`);
  if (/[[\]]/.test(rest)) fail(at, `лишние скобки в «${m}»`);
  if (/[?!,.:;]/.test(rest)) fail(at, `нужны японские знаки препинания в «${m}»`);
  if (/[а-яё]/i.test(m)) fail(at, `русские буквы в «${m}»`);
  if (/　/.test(m)) fail(at, `широкий пробел в «${m}»`);
  if (!word) {
    if (!/[。！？…」』]$/.test(m.trim())) fail(at, `нет знака в конце: «${m}»`);
    for (const t of tokens(m)) { const b = strip(bare(t)); if (b.length > 9 && (b.match(/[ぁ-ん]/g) ?? []).length > 6) fail(at, `слова не разделены пробелами: «${t}»`); }
  }
  return m.trim().replace(/ +/g, ' ');
}
const ru = (s, at) => { if (!s) fail(at, 'нет перевода'); if (/[ぁ-んァ-ヶ]/.test(s)) fail(at, `японские знаки в переводе: «${s}»`); return s; };

// ——— озвучка ———
const audio = new Map();
/** voice: номер голоса в scripts/build-audio.py. Одна и та же фраза записывается один раз. */
const say = (m, voice = 0) => { const s = tight(m); if (s && !audio.has(audioKey(s))) audio.set(audioKey(s), { text: m.trim(), voice }); };
const VOICE_OF = { 'Аня': 0, 'Юки': 1, 'Харука': 2, 'Мио': 3 };
const voiceOf = (who) => VOICE_OF[who] ?? 2 + ([...who].reduce((a, c) => a + c.charCodeAt(0), 0) % 3);

const pitch = existsSync('scripts/pitch.json') ? JSON.parse(readFileSync('scripts/pitch.json', 'utf8')) : {};
const strokes = existsSync('src/generated/strokes.json') ? JSON.parse(readFileSync('src/generated/strokes.json', 'utf8')) : null;

// ——— слова ———
const seenWords = new Map();
/** «食[た]べる {v} = есть, кушать # пометка». Вид: v глагол, i и na прилагательные, s существительное с する. */
function word(src, at, where) {
  const [main, note] = src.split(' # '), eq = cutEq(main);
  if (!eq) return fail(at, 'нет « = »');
  const m = eq[0].match(/^(.*?)(?: \{(v|i|na|s)\})?$/);
  if (/[{}]/.test(m[1])) return fail(at, `непонятная пометка в «${eq[0]}»`);
  const list = splitAlt(m[1]).map((x) => ja(x, at, { word: true })), kind = m[2], id = `w:${bare(list[0])}`, senses = semi(ru(eq[1], at));
  if (seenWords.has(id)) fail(at, `слово «${bare(list[0])}» уже есть: ${seenWords.get(id)}`);
  seenWords.set(id, where);
  const b = bare(list[0]);
  if (kind === 'v' && !/[うくぐすつぬぶむる]$/.test(b)) fail(at, `глагол должен стоять в словарной форме: «${b}»`);
  if (kind === 'i' && !/い$/.test(b)) fail(at, `い-прилагательное должно кончаться на い: «${b}»`);
  if (!kind && senses.some((r) => /^[а-яё]+(ть|ться|ти|тись|чь)([ ,]|$)/.test(r)) && /[うくぐすつぬぶむる]$/.test(b)) fail(at, `глаголу «${b}» нужна пометка {v}`);
  if (!kind && senses.some((r) => /^[а-яё]+(ый|ий|ой)(,|$)/.test(r) && !/^(который|какой|такой|русский|следующий|прошлый|другой|домой|первый|каждый)/.test(r))) fail(at, `прилагательному «${b}» нужна пометка {i} или {na}: иначе это существительное, и перевод должен быть существительным`);
  const tone = pitch[tight(list[0])];
  return { id, ja: list, ru: senses, ...(note ? { note: note.trim() } : {}), ...(kind ? { k: kind } : {}), ...(tone !== undefined ? { p: tone } : {}) };
}

// ——— программа: слова и кандзи каждой темы ———
const plan = [];
for (const { line } of read('plan.txt')) {
  if (line.startsWith('@@ ')) continue;
  if (line.startsWith('=== ')) { const [title, rus, icon] = line.slice(4).split(' | '); plan.push({ title, ru: rus, icon, words: [], kanji: '' }); }
  else if (line.startsWith('kanji: ')) plan.at(-1).kanji = line.slice(7);
  else if (line.includes(' = ')) plan.at(-1).words.push(line);
}

// ——— темы курса ———
const stages = [];
const seenKanji = new Map();
const unitNo = (n, i) => `u${String((n - 1) * 8 + i).padStart(2, '0')}`;
for (const file of readdirSync('content').filter((f) => /^\d.*\.txt$/.test(f)).sort()) try {
  const n = Number(file[0]);
  let stage, unit, sec;
  for (const { line, at } of read(file)) {
    if (line.startsWith('@@ ')) {
      const [title, level, goal] = line.slice(3).split(' | ');
      stages.push(stage = { id: `s${n}`, title, level, goal, units: [] });
      continue;
    }
    if (line.startsWith('=== ')) {
      const [title, rus, icon] = line.slice(4).split(' | ');
      unit = { id: unitNo(n, stage.units.length + 1), title, ru: rus, icon, goal: '', words: [], kanji: [], phrases: [], tip: { title: '', body: [] }, drills: [], dialogue: { title: '', lines: [] }, quiz: [], at };
      stage.units.push(unit); sec = null;
      continue;
    }
    if (line.startsWith('goal: ')) { unit.goal = line.slice(6); continue; }
    if (line.startsWith('grammar: ') || line.startsWith('kanji: ')) continue;
    const head = line.match(/^\[([a-z]+)\]\s*(.*)$/);
    if (head) {
      sec = head[1];
      if (sec === 'tip') unit.tip.title = head[2];
      if (sec === 'dialogue') unit.dialogue.title = head[2];
      continue;
    }
    if (sec === 'words') {
      const w = word(line, at, unit.id);
      if (w) { unit.words.push(w); say(w.ja[0]); }
    } else if (sec === 'kanji') {
      const [k, mean, on, kun, hint, ex] = line.split(' | ').map((x) => x.trim());
      if (!ex || [...k].length !== 1) { fail(at, 'кандзи: «食 | значение | オン | くん | подсказка | слово = перевод; слово = перевод»'); continue; }
      const read1 = (s) => (s === '—' ? [] : s.split('、').map((x) => x.trim()));
      for (const r of read1(on)) if (!/^[ァ-ヶー]+$/.test(r)) fail(at, `онное чтение пишут катаканой: «${r}»`);
      for (const r of read1(kun)) if (!/^[ぁ-ん]+(\([ぁ-ん]+\))?$/.test(r)) fail(at, `кунное чтение: «${r}», нужно вроде «た(べる)»`);
      const words = semi(ex).map((x) => { const e = cutEq(` ${x}`.replace(/^ /, '')); if (!e) { fail(at, `пример «${x}» без перевода`); return null; } return { ja: ja(e[0], at, { word: true }), ru: ru(e[1], at) }; }).filter(Boolean);
      if (words.length < 2 || words.length > 4) fail(at, 'нужно 2–4 слова с этим иероглифом');
      for (const w of words) if (!bare(w.ja).includes(k)) fail(at, `в слове «${bare(w.ja)}» нет иероглифа ${k}`);
      if (seenKanji.has(k)) fail(at, `иероглиф ${k} уже есть в ${seenKanji.get(k)}`);
      seenKanji.set(k, unit.id);
      if (strokes && !strokes[k]) fail(at, `нет порядка черт для ${k}`);
      unit.kanji.push({ k, ru: mean, on: read1(on), kun: read1(kun), hint, words });
      words.forEach((w) => say(w.ja));
    } else if (sec === 'phrases') {
      const eq = cutEq(line);
      if (!eq) { fail(at, 'нет « = »'); continue; }
      const list = splitAlt(eq[0]).map((x) => ja(x, at));
      unit.phrases.push({ id: `${unit.id}p${unit.phrases.length}`, ja: list, ru: ru(eq[1], at) });
      say(list[0]);
    } else if (sec === 'drills') {
      const [left, rest] = line.split(' | '), eq = rest && cutEq(rest);
      if (!eq || left.split('___').length !== 2) { fail(at, 'упражнение: нужен один пропуск, « | » и « = »'); continue; }
      // «を / から; が; に»: から тоже верно, если его впишут сами, но среди вариантов его нет.
      const all = semi(eq[0]), also = splitAlt(all[0] ?? '').slice(1), options = all.map((x, i) => (i ? x : splitAlt(x)[0]));
      also.forEach((o) => ja(o, at, { word: true }));
      if (options.length !== 3 || new Set(options.map(bare)).size !== 3) fail(at, `нужно 3 разных варианта: ${options.join('; ')}`);
      options.forEach((o) => ja(o, at, { word: true }));
      const hint = left.match(/\(([^)]*)\)/)?.[1], text = left.replace(/\s*\([^)]*\)/g, '').trim();
      ja(text.replace('___', options[0] ?? ''), at);
      unit.drills.push({ id: `${unit.id}d${unit.drills.length}`, text, options, ru: ru(eq[1], at), ...(also.length ? { also } : {}), ...(hint ? { hint } : {}) });
      say(text.replace('___', options[0] ?? ''));
    } else if (sec === 'dialogue') {
      const m = line.match(/^([^:：]+): (.*)$/), eq = m && cutEq(m[2]);
      if (!eq) { fail(at, 'диалог: «Имя: текст = перевод»'); continue; }
      if (!/^[А-ЯЁ]/.test(m[1])) fail(at, `имя говорящего по-русски: «${m[1]}»`);
      unit.dialogue.lines.push({ who: m[1], ja: ja(eq[0], at), ru: ru(eq[1], at) });
      say(eq[0], voiceOf(m[1]));
    } else if (sec === 'quiz') {
      const [q, opts] = line.split(' | '), options = semi(opts ?? '');
      if (options.length < 2) { fail(at, 'вопрос без вариантов'); continue; }
      unit.quiz.push({ q, options });
    } else if (sec === 'tip') {
      unit.tip.body.push(line);
      if ((line.match(/\{/g) || []).length !== (line.match(/\}/g) || []).length) fail(at, 'непарные фигурные скобки');
      for (const m of line.matchAll(/\{([^}]+)\}/g)) { ja(m[1], at, { word: true }); say(m[1]); }
      if (/[一-鿿ぁ-んァ-ヶ]{2}/.test(line.replace(/\{[^}]+\}|\*\*[ぁ-んァ-ヶー〜]{1,6}\*\*/g, ''))) fail(at, 'японский текст в правиле берём в фигурные скобки {…}');
    } else fail(at, 'строка вне раздела');
  }
  stage.units.forEach((u, i) => {
    const p = plan[(n - 1) * 8 + i], at = u.at; delete u.at;
    if (!p) return fail(at, 'такой темы нет в программе');
    if (p.title !== u.title) fail(at, `по программе тема «${p.title}»`);
    const want = p.words.map((w) => `w:${bare(splitAlt(w.split(' # ')[0].split(' = ')[0].replace(/ \{.*\}/, ''))[0])}`), have = u.words.map((w) => w.id);
    for (const w of want) if (!have.includes(w)) fail(at, `нет слова из программы: ${w.slice(2)}`);
    for (const k of p.kanji) if (!u.kanji.some((x) => x.k === k)) fail(at, `нет иероглифа из программы: ${k}`);
    if (u.phrases.length < 10) fail(at, `мало фраз: ${u.phrases.length}, нужно 10–12`);
    if (u.drills.length < 8) fail(at, `мало упражнений: ${u.drills.length}, нужно 8–10`);
    if (u.dialogue.lines.length < 6) fail(at, `мало реплик: ${u.dialogue.lines.length}, нужно 6–9`);
    if (u.quiz.length !== 3) fail(at, 'нужно 3 вопроса к диалогу');
    if (u.tip.body.length < 4) fail(at, 'слишком короткое правило');
    // Слова темы должны встречаться в её фразах и диалоге: иначе их негде вспоминать.
    const text = [...u.phrases.map((x) => x.ja[0]), ...u.dialogue.lines.map((x) => x.ja), ...u.drills.map((d) => d.text.replace('___', d.options[0]))].map((x) => bare(x)).join(' ');
    const unused = u.words.filter((w) => ![...(w.k ? allForms(w.ja[0], w.k === 's' ? 'na' : w.k).keys() : w.ja)].some((f) => text.includes(strip(bare(f)))) );
    if (unused.length > 2) fail(at, `слова темы не встречаются в её фразах, упражнениях и диалоге: ${unused.map((w) => bare(w.ja[0])).join(', ')}`);
  });
  if (stage.units.length !== 8) fail(`${file}:1`, `тем ${stage.units.length}, а нужно 8`);
} catch (e) { fail(`${file}:1`, `файл не разобрать: ${e.message}`); }
// Пока тема не написана, её слова берём из программы: так можно проверять рассказы и наборы раньше.
const draft = [];
plan.forEach((p, i) => { const id = `u${String(i + 1).padStart(2, '0')}`; if (!stages.some((s) => s.units.some((u) => u.id === id))) for (const l of p.words) { const w = word(l, 'plan.txt', id); if (w) draft.push(w); } });
const unitIds = new Set(plan.map((_, i) => `u${String(i + 1).padStart(2, '0')}`));
const units = stages.flatMap((s) => s.units);

// ——— наборы слов ———
// «薬[くすり] = лекарство # пометка | この *薬[くすり]* を 飲[の]んで ください。 = Примите это лекарство.»
const packs = [];
const bySense = new Map();
{
  const sense = (w, where) => { for (const r of w.ru) { const k = r.toLowerCase(); bySense.set(k, [...(bySense.get(k) ?? []), { w, where }]); } };
  for (const u of units) for (const w of u.words) sense(w, u.id);
  for (const w of draft) sense(w, 'u');
  for (const f of existsSync('content/words') ? readdirSync('content/words').filter((x) => x.endsWith('.txt')).sort() : []) {
    let grp = '', pack;
    try { for (const { line, at: full } of read(`words/${f}`)) {
      const at = full.replace('words/', '');
      if (line.startsWith('@@ ')) { grp = line.slice(3); continue; }
      if (line.startsWith('### ')) {
        const [id, title, rus, icon, after] = line.slice(4).split(' | ');
        if (!unitIds.has(after)) fail(at, `нет темы ${after}`);
        if (!/^[a-z0-9-]+$/.test(id)) fail(at, `номер набора латиницей: «${id}»`);
        pack = { id: `k:${id}`, group: grp, title: ja(title, at, { word: true }), ru: rus, icon, after, words: [], at };
        if (packs.some((k) => k.id === pack.id)) fail(at, `набор ${id} уже есть`);
        packs.push(pack);
        continue;
      }
      const cut = line.indexOf(' | ');
      if (cut < 0) { fail(at, 'нет примера'); continue; }
      const w = word(line.slice(0, cut), at, pack.id), eq = cutEq(line.slice(cut + 3));
      if (!w || !eq) { if (!eq) fail(at, 'нет перевода примера'); continue; }
      const m = eq[0].match(/^([^*]*)\*([^*]+)\*([^*]*)$/);
      if (!m) { fail(at, 'в примере нужно выделить звёздочками одно слово'); continue; }
      const text = m[1] + m[2] + m[3];
      ja(text, at);
      if (/^\S/.test(m[3]) && !/^[。、！？…」]/.test(m[3])) fail(at, `после *слова* нужен пробел или знак: «${eq[0]}»`);
      const stem = strip(bare(w.ja[0])), shown = strip(bare(m[2]));
      if (stem[0] !== shown[0] && kana(w.ja[0])[0] !== kana(m[2])[0]) fail(at, `в примере выделено «${shown}», а слово «${stem}»`);
      w.ex = { ja: text, ru: ru(eq[1], at), at: [m[1].length, m[2].length] };
      pack.words.push(w); sense(w, pack.id);
      say(w.ja[0]); say(text, 1);
    } } catch (e) { fail(`${f}:1`, `файл не разобрать: ${e.message}`); }
  }
  // «Напиши по-японски: …» честно только тогда, когда перевод ведёт к одному слову.
  for (const [r, list] of bySense) {
    if (list.length < 2) continue;
    const plain = list.filter((x) => !x.w.note);
    if (plain.length > 1) { const k = list.find((x) => x.where.startsWith('k:')); fail(k ? packs.find((p) => p.id === k.where).at : 'plan.txt', `один перевод «${r}» у ${list.map((x) => `${bare(x.w.ja[0])} (${x.where})`).join(', ')}: уточни перевод или добавь пометку # …`); }
  }
  for (const k of packs) { if (k.words.length < 21 || k.words.length > 27) fail(k.at, `в наборе «${k.ru}» слов ${k.words.length}, а нужно 21–27`); delete k.at; }
}

// ——— словарь для перевода по касанию ———
const dict = new Map(); // слово из текста → { ru, id }
const put = (f, rus, id, force) => { const k = wordKey(f); if (!k) return; const old = dict.get(k); if (!old || force) dict.set(k, { ru: rus, id }); else if (old.id !== id && !old.ru.includes(rus)) dict.set(k, { ru: `${old.ru} или ${rus}`, id: old.id }); };
const base = new Set();
for (const { line, at } of read('base.txt')) {
  if (line.startsWith('#')) continue;
  const eq = cutEq(line);
  if (!eq) { fail(at, 'нет « = »'); continue; }
  for (const w of eq[0].split('、')) { put(ja(w.trim(), at, { word: true }), eq[1], undefined, true); base.add(wordKey(w)); }
}
const all = [...units.flatMap((u) => u.words), ...draft, ...packs.flatMap((k) => k.words)], late = [], entries = new Set();
const put2 = (w, f, r) => { if (base.has(wordKey(f))) return; put(f, r, w.id); const k = kana(f); if (KANJI.test(bare(f)) && strip(k).length > 2 && !dict.has(strip(k))) put(k, r, w.id); };
// Сначала сами слова, потом их формы: 休み это «выходной», а уже потом основа от «отдыхать».
for (const w of all) for (const m of w.ja) { put2(w, m, w.ru.join(', ')); entries.add(wordKey(m)); }
for (const w of all) if (w.k) for (const m of w.ja) {
  const d = w.k === 's' ? `${m}する` : m;
  for (const [f, note] of allForms(d, w.k === 's' ? 'v' : w.k)) {
    if (!note || (/^(основа|приказ)/.test(note) && entries.has(wordKey(f)))) continue;
    const say = () => put2(w, f, `${bare(d)}: ${w.ru.join(', ')} (${note})`);
    // 開けて это почти всегда 開ける, а не «может» от 開く: такие формы записываем последними и только на свободное место.
    if (/^(может|страдательная|заставить)/.test(note)) late.push(() => { const old = dict.get(wordKey(f)); if (!old || old.id === w.id) say(); }); else say();
  }
}
for (const f of late) f();
for (const u of units) for (const k of u.kanji) for (const w of k.words) if (!dict.has(wordKey(w.ja))) put(w.ja, w.ru);
const COUNT = { 時: 'час', 分: 'минута', 円: 'иен', 人: 'человек', 枚: 'плоские предметы', 本: 'длинные предметы', 杯: 'чашки и миски', 回: 'раз', 年: 'год', 月: 'месяц', 日: 'день месяца', 階: 'этаж', 歳: 'лет', 番線: 'платформа', 番: 'номер', 個: 'штуки', 匹: 'маленькие животные', 冊: 'книги', 台: 'машины', 度: 'раз, градус', 週間: 'недели', 時間: 'часы', か月: 'месяцы', 年間: 'годы', 日間: 'дни', つ: 'штуки', 号室: 'номер комнаты', 時半: 'половина часа', キロ: 'килограммы, километры', 万円: 'десятки тысяч иен', ページ: 'страница', 歩: 'шаги', 通: 'письма' };
const number = (k) => { const m = k.match(/^([0-9０-９〇一二三四五六七八九十百千万何]+)(.*)$/); return m && (!m[2] || COUNT[m[2].replace(/(ごろ|くらい|ぐらい|目|間|半)$/, '') || m[2]]) ? `число${m[2] ? `: ${COUNT[m[2].replace(/(ごろ|くらい|ぐらい|目|間|半)$/, '') || m[2]] ?? ''}` : ''}` : null; };
const meaning = (t) => { const k = wordKey(t), hit = dict.get(k); if (hit) return hit; const n = number(k); return n ? { ru: n } : null; };

// ——— истории ———
// story.txt: главы про кошку, по порядку. tales-*.txt: отдельные рассказы, к ним приписаны наборы слов.
const stories = [];
for (const file of ['story.txt', ...readdirSync('content').filter((f) => /^tales.*\.txt$/.test(f)).sort()]) {
  let st, sec;
  for (const { line, at } of read(file)) {
    if (line.startsWith('### ')) {
      const [id, title, rus, after, icon, from] = line.slice(4).split(' | ');
      if (!unitIds.has(after)) fail(at, `нет темы ${after}`);
      const used = file !== 'story.txt' ? semi(from ?? '').map((x) => { const k = packs.find((p) => p.id === `k:${x}`); if (!k) fail(at, `нет набора «${x}»`); return `k:${x}`; }) : undefined;
      st = { id: `${used ? 'c' : 'h'}:${id}`, ...(used ? { packs: used } : {}), title: ja(title, at, { word: true }), ru: rus, after, icon, lines: [], gloss: [], quiz: [], at };
      stories.push(st); sec = 'text';
      continue;
    }
    const head = line.match(/^\[([a-z]+)\]$/);
    if (head) { sec = head[1]; continue; }
    if (sec === 'quiz') {
      const [q, opts] = line.split(' | '), options = semi(opts ?? '');
      if (options.length !== 3) { fail(at, 'у вопроса должно быть 3 варианта'); continue; }
      st.quiz.push({ q, options });
      continue;
    }
    const eq = cutEq(line);
    if (!eq) { fail(at, 'нет « = »'); continue; }
    if (sec === 'gloss') st.gloss.push([ja(eq[0], at, { word: true }), ru(eq[1], at)]);
    else { st.lines.push({ ja: ja(eq[0], at), ru: ru(eq[1], at) }); say(eq[0], file === 'story.txt' ? 2 : 1); }
  }
}
/** Перевод каждого слова текста. Ключ: слово без знаков препинания. Значение: [перевод, карточка курса]. */
function glossary(lines, own = new Map()) {
  const out = {}, miss = new Set();
  for (const l of lines) for (const t of tokens(l.ja)) { const k = wordKey(t); if (!k) continue; const g = own.get(k), d = meaning(t); if (g) out[k] = [g]; else if (d) out[k] = d.id ? [d.ru, d.id] : [d.ru]; else miss.add(k); }
  return { out, miss };
}
for (const st of stories) {
  const own = new Map(st.gloss.map(([m, r]) => [wordKey(m), r]));
  const all = new Set(st.lines.flatMap((l) => tokens(l.ja).map(wordKey)));
  for (const k of own.keys()) if (!all.has(k)) fail(st.at, `лишнее в [gloss]: «${k}» нет в тексте отдельным словом`);
  const { out, miss } = glossary(st.lines, own);
  if (miss.size) fail(st.at, `нет перевода, добавь в [gloss] ровно в таком виде: ${[...miss].join('、')}`);
  st.dict = out;
  if (st.quiz.length !== 3) fail(st.at, 'нужно 3 вопроса');
  if (st.packs) {
    const mine = packs.filter((k) => st.packs.includes(k.id)).flatMap((k) => k.words), ids = new Set(Object.values(out).map((x) => x[1]).filter(Boolean));
    const met = mine.filter((w) => ids.has(w.id)); st.met = met.length;
    if (mine.length && met.length < 10) fail(st.at, `слов из наборов только ${met.length}, нужно хотя бы 10: ${met.map((w) => bare(w.ja[0])).join('、')}`);
  }
  // Дальше слово считается знакомым: в следующих главах объяснять его ещё раз не нужно.
  for (const [m, r] of st.gloss) if (!dict.has(wordKey(m))) put(m, r);
  delete st.gloss; delete st.at;
}
for (const u of units) u.dict = glossary([...u.dialogue.lines, ...u.phrases.map((p) => ({ ja: p.ja[0] }))]).out;

// ——— рассказ на время ———
const talks = [];
{
  let t, sec;
  for (const { line, at } of read('talks.txt')) {
    if (line.startsWith('### ')) {
      const [id, title, rus, icon, after, secs] = line.slice(4).split(' | ');
      if (!unitIds.has(after)) fail(at, `нет темы ${after}`);
      t = { id: `t:${id}`, title: ja(title, at, { word: true }), ru: rus, icon, after, secs: (secs ?? '').split(',').map(Number), points: [], useful: [] };
      if (t.secs.length !== 3 || !t.secs.every((x, i) => x > 0 && (!i || x < t.secs[i - 1]))) fail(at, 'нужны три убывающих времени в секундах');
      talks.push(t); sec = 'points';
      continue;
    }
    if (line === '[useful]') { sec = 'useful'; continue; }
    const eq = cutEq(line);
    if (!eq) { fail(at, 'нет « = »'); continue; }
    t[sec].push({ ja: ja(eq[0], at), ru: ru(eq[1], at) }); say(eq[0], sec === 'points' ? 1 : 0);
  }
  for (const x of talks) if (x.points.length < 3 || x.points.length > 5 || x.useful.length < 4) fail('talks.txt', `${x.ru}: нужно 3–5 вопросов и хотя бы 4 полезные фразы`);
}

// ——— дорога кошки домой: километры те же, что очки за занятия ———
const trip = [];
for (const { line, at } of read('trip.txt')) {
  if (line.startsWith('### ')) {
    const [id, name, rus, km, scene] = line.slice(4).split(' | ');
    if (!scene || !(Number(km) >= 0) || (trip.length && Number(km) <= trip.at(-1).km)) fail(at, 'нужны имя, перевод, растущие километры и картинка');
    trip.push({ id, name: ja(name, at, { word: true }), ru: rus, km: Number(km), scene }); say(name);
  } else if (line.startsWith('> ')) trip.at(-1).fact = line.slice(2);
  else { const eq = cutEq(line); if (!eq) { fail(at, 'нет « = »'); continue; } Object.assign(trip.at(-1), { ja: ja(eq[0], at), tr: eq[1] }); say(eq[0], 1); }
}
for (const s of trip) if (!s.ja || !s.fact) fail('trip.txt', `${s.id}: нужны фраза с переводом и факт`);

// ——— гардероб Моти и её реплики ———
const SLOTS = ['skin', 'head', 'eyes', 'neck', 'back', 'paw', 'feet', 'pet'];
const wardrobe = { sets: [], items: [], says: [] };
let outfitId = null, talking = false;
for (const { line, at } of read('wardrobe.txt')) {
  if (line.startsWith('# ')) continue;
  if (line.startsWith('### ')) {
    const [id, name, rus] = line.slice(4).split(' | ');
    talking = id === 'says'; outfitId = rus ? id : null;
    if (rus) { wardrobe.sets.push({ id, ja: ja(name, at, { word: true }), ru: rus }); say(name); }
    continue;
  }
  if (talking) { const eq = cutEq(line); if (!eq) { fail(at, 'нет « = »'); continue; } wardrobe.says.push({ ja: ja(eq[0], at), ru: eq[1] }); say(eq[0]); continue; }
  const [id, slot, name, rus, rarity, cost, how] = line.split(' | ');
  if (!/^[a-z]+$/.test(id) || !SLOTS.includes(slot) || !rus || !(rarity >= 1 && rarity <= 4)) { fail(at, 'нужны id, место, название, перевод и редкость'); continue; }
  if (wardrobe.items.some((x) => x.id === id)) fail(at, `вещь ${id} уже есть`);
  const [way, val] = how?.includes(':') ? [how.slice(0, how.indexOf(':')), how.slice(how.indexOf(':') + 1)] : [how];
  if (!(Number(cost) > 0) === !way) fail(at, 'у вещи должна быть или цена, или особый способ её получить');
  wardrobe.items.push({ id, slot, ja: ja(name, at, { word: true }), ru: rus, rarity: Number(rarity), cost: Number(cost), ...(way === 'prize' ? { prize: outfitId } : outfitId ? { set: outfitId } : {}), ...(way === 'ach' ? { ach: val } : way === 'month' ? { month: Number(val) } : {}) });
  say(name);
}
for (const s of wardrobe.sets) if (wardrobe.items.filter((x) => x.set === s.id).length !== 3 || wardrobe.items.filter((x) => x.prize === s.id).length !== 1) fail('wardrobe.txt', `${s.id}: в наборе нужны три вещи и один окрас`);
for (let m = 1; m <= 12; m++) if (wardrobe.items.filter((x) => x.month === m).length !== 1) fail('wardrobe.txt', `нужна одна вещь месяца ${m}`);

// ——— азбуки ———
const kanaRows = [];
for (const { line, at } of read('kana.txt')) {
  if (line.startsWith('### ')) { const [id, title, after] = line.slice(4).split(' | '); kanaRows.push({ id, title, set: after, signs: [] }); continue; }
  const [k, r, hint] = line.split(' | ');
  if (!r) { fail(at, 'знак: «あ | a | подсказка»'); continue; }
  kanaRows.at(-1).signs.push({ k, r, ...(hint ? { hint } : {}) }); say(k);
}

// ——— звуки: пары записаны тремя голосами, чтобы ухо привыкало к звуку, а не к диктору ———
const sounds = existsSync('content/sounds.json') ? JSON.parse(readFileSync('content/sounds.json', 'utf8')) : [];
for (const g of sounds) for (const p of g.pairs) for (const m of [p[0], p[2]]) { ja(m, 'sounds.json', { word: true }); for (const v of [0, 1, 2]) audio.set(audioKey(`${tight(m)}#${v}`), { text: m, voice: v }); }

// ——— глаголы и прилагательные тренажёра: все слова тем с пометками {v}, {i}, {na} ———
const SKIP = new Set(['いい', 'くれる', 'いらっしゃる', 'おっしゃる', 'なさる', 'いただく', '召し上がる', '伺う', '参る', '申す', '見える', '聞こえる', 'できる', '似合う', '晴れる', '曇る', 'ほしい', '申し訳ない', '叶う', '燃える', '助かる']);
// Некоторые формы грамматически возможны, но так не говорят.
const NO = { ある: ['tai', 'pot', 'vol', 'pass', 'caus'], いる: ['pass'], なる: ['pass'], 始まる: ['tai', 'pot', 'vol', 'pass', 'caus'], 終わる: ['pot', 'vol', 'pass', 'caus'], 開く: ['tai', 'pot', 'vol', 'pass', 'caus'], 閉まる: ['tai', 'pot', 'vol', 'pass', 'caus'], 止まる: ['pass'], 届く: ['tai', 'pot', 'vol', 'pass', 'caus'], 切れる: ['tai', 'pot', 'vol', 'pass', 'caus'], 続く: ['tai', 'pot', 'vol', 'pass', 'caus'], 困る: ['tai', 'pot', 'vol', 'pass'], 壊れる: ['tai', 'pot', 'vol', 'pass', 'caus'], 増える: ['tai', 'pot', 'vol', 'pass', 'caus'], 減る: ['tai', 'pot', 'vol', 'pass', 'caus'], 治る: ['pot', 'vol', 'pass', 'caus'], 違う: ['tai', 'pot', 'vol', 'pass', 'caus'], 疲れる: ['tai', 'pot', 'vol', 'pass'], 遅れる: ['tai', 'pot', 'vol', 'pass'], 知る: ['vol'], 間に合う: ['pot', 'vol', 'pass', 'caus'], 集まる: ['pass'], 出る: ['pass'], 着く: ['pass'], 変わる: ['pass'], 太る: ['pass'], 痩せる: ['pass'], 落ち着く: ['pass'], 慣れる: ['pass'], 喜ぶ: ['tai', 'pot'], なくす: ['tai', 'vol'], 落とす: ['tai'], 忘れる: [], 間違える: ['tai', 'vol'], しまう: ['pot', 'pass'], 思う: ['vol'] };
const verbs = [];
for (const u of units) for (const w of u.words) {
  if (!['v', 'i', 'na'].includes(w.k) || SKIP.has(bare(w.ja[0]))) continue;
  const no = NO[bare(w.ja[0])] ?? [];
  const ids = FORMS.filter((f) => f.kind === (w.k === 'v' ? 'v' : 'a') && !no.includes(f.id) && form(w.ja[0], w.k, f.id)).map((f) => f.id);
  verbs.push({ dict: w.ja[0], ru: w.ru.join(', '), unit: u.id, k: w.k, forms: ids, ...(w.k === 'v' ? { g: group(w.ja[0]) } : {}) });
  for (const id of ids) say(form(w.ja[0], w.k, id));
}

if (only) {
  const mine = errors.filter((e) => only.some((f) => e.startsWith(`${f}:`)));
  console.log(mine.length ? `${mine.join('\n')}\n\nошибок: ${mine.length}` : 'ошибок нет');
  process.exit(mine.length ? 1 : 0);
}
if (errors.length && !process.argv.includes('--draft')) { console.error(`${errors.slice(0, 200).join('\n')}\n\nошибок: ${errors.length}`); process.exit(1); }

const names = (texts) => {
  const out = new Set();
  for (const t of texts) for (const part of t.split(/[.!?…]\s*/)) part.split(/\s+/).slice(1).forEach((w) => { const c = w.replace(/[.,!?…:;«»]/g, ''); if (/^\p{Lu}/u.test(c)) out.add(c); });
  return [...out].sort();
};
const properRu = names([...units.flatMap((u) => [...u.phrases.map((p) => p.ru), ...u.dialogue.lines.map((l) => l.ru)]), ...packs.flatMap((k) => k.words.map((w) => w.ex.ru))]);
mkdirSync('src/generated', { recursive: true });
// Рассказы идут по темам, а не по файлам авторов.
const nth = new Map(units.map((u, i) => [u.id, i])); stories.sort((a, b) => Number(!!a.packs) - Number(!!b.packs) || nth.get(a.after) - nth.get(b.after));
writeFileSync('src/generated/course.json', JSON.stringify({ stages, packs, talks, trip, wardrobe, kana: kanaRows, verbs, properRu, sounds, stories }));
writeFileSync('scripts/audio-list.json', JSON.stringify([...audio].map(([key, x]) => ({ key, ...x })), null, 0));
// Какие знаки встречаются в курсе и на экранах: по ним сборка решает, какие куски японского шрифта положить в приложение.
const screens = ['src/lib', 'src/ui'].flatMap((d) => readdirSync(d).map((f) => readFileSync(`${d}/${f}`, 'utf8')));
const chars = new Set(); for (const c of JSON.stringify([stages, packs, talks, trip, wardrobe, kanaRows, sounds, stories, screens])) if (c.charCodeAt(0) > 0x2fff) chars.add(c);
writeFileSync('scripts/chars.txt', [...chars].sort().join(''));
const n = (f) => units.reduce((a, u) => a + f(u), 0);
console.log(`этапов ${stages.length}, тем ${units.length}, слов ${n((u) => u.words.length)}, кандзи ${seenKanji.size}, фраз ${n((u) => u.phrases.length)}, упражнений ${n((u) => u.drills.length)}, реплик ${n((u) => u.dialogue.lines.length)}, наборов ${packs.length} (слов ${packs.reduce((a, k) => a + k.words.length, 0)}), историй ${stories.length}, тем для рассказа ${talks.length}, остановок ${trip.length}, вещей ${wardrobe.items.length}, слов в тренажёре ${verbs.length}, аудио ${audio.size}`);
