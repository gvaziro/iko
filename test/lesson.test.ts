import { expect, test, vi } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { course, packs, unitIndex, units, wordById } from '../src/lib/course';
import { allAudioOf, inExample, kanaAudio, kanjiCard, KINDS, lessonCards, makeKana, makeLesson, makePack, makeProbe, makeReview, makeSpeaking, makeStageTest, makeTalk, packAudio, partId, partWords, PARTS, rowId, signCard, soundAudio, speedItems, storyAudio, talkAudio, tapWord, tripAudio, unitCards } from '../src/lib/lesson';
import { check } from '../src/lib/text';
import { verbAudio } from '../src/lib/verbs';
import { bare, flat, kana, strip, tight } from '../shared/jp.js';
import { emptyState } from '../shared/merge.js';
import { audioKey } from '../shared/hash.js';
import type { Card, Exercise, Progress } from '../src/lib/types';

const every = [...units.flatMap(allAudioOf), ...soundAudio(), ...packAudio(), ...talkAudio(), ...storyAudio(), ...tripAudio(), ...kanaAudio(), ...verbAudio()];
const list = new Set((JSON.parse(readFileSync('scripts/audio-list.json', 'utf8')) as { key: string }[]).map((x) => x.key));
const keyOf = (t: string) => audioKey(tight(t));
const card = (s: number): Card => ({ due: 0, s, d: 5, r: 1, l: 0, st: 2, lr: 1 });
const strokes = JSON.parse(readFileSync('src/generated/strokes.json', 'utf8')) as Record<string, unknown>;

function verify(e: Exercise, where: string) {
  const at = `${where} ${e.t} ${JSON.stringify(e).slice(0, 220)}`;
  if ('options' in e) {
    const a = e.t === 'reply' ? e.line.ja : e.answer;
    expect(e.options, at).toContain(a);
    expect(new Set(e.options).size, at).toBe(e.options.length);
    expect(e.options.length, at).toBeGreaterThanOrEqual(e.t === 'gap' && e.typed ? 1 : 2);
  }
  if (e.t === 'choice') expect(e.options.length, at).toBeGreaterThanOrEqual(3);
  if (e.t === 'match') { expect(e.pairs.length, at).toBe(5); expect(new Set(e.pairs.map((p) => p.ru)).size, at).toBe(5); expect(new Set(e.pairs.map((p) => p.ja)).size, at).toBe(5); }
  if (e.t === 'build') { // ответ обязан складываться из плиток
    const norm = (s: string) => strip(bare(s)).toLowerCase(), want = norm(e.answers[0]), pool = e.tiles.map(norm);
    const can = (rest: string, left: string[]): boolean => !rest || left.some((t, i) => !!t && rest.startsWith(t) && can(rest.slice(t.length), left.filter((_, j) => j !== i)));
    expect(can(want.replace(/\s+/g, ''), pool.map((t) => t.replace(/\s+/g, ''))), `${at} нет «${want}» из ${pool}`).toBe(true);
  }
  if (e.t === 'gap') { for (const x of [e.answer, bare(e.answer)]) expect(check(x, [e.answer], true).ok, at).toBe(true); expect(check(kana(e.answer), [e.answer], true).ok, at).toBe(true); for (const x of e.also ?? []) expect(e.options, at).not.toContain(x); }
  if (e.t === 'write') for (const c of e.char) expect(strokes[c], `${at} нет черт`).toBeTruthy();
  const say = e.t === 'type' ? [e.say ?? e.answers[0]] : 'say' in e ? [e.say] : e.t === 'speak' ? [e.ja] : e.t === 'dictation' ? [e.answers[0]] : e.t === 'intro' ? [e.word.ja[0]] : [];
  for (const s of say) expect(list.has(keyOf(s)), `${at} нет озвучки «${s}»`).toBe(true);
}

test('все уроки всех тем собираются корректно', () => {
  for (const u of units) for (const k of KINDS) for (let i = 0; i < 3; i++) {
    const l = makeLesson(u, k.kind);
    expect(l.length, `${u.id} ${k.kind}`).toBeGreaterThanOrEqual(8);
    expect(new Set(l.map((e) => e.key)).size).toBe(l.length);
    l.forEach((e) => verify(e, `${u.id}:${k.kind}`));
  }
});
test('каждое слово, иероглиф и правило попадает в повторение', () => {
  for (const u of units) expect(KINDS.flatMap((k) => lessonCards(u, k.kind)).sort()).toEqual([...u.words.map((w) => w.id), ...u.kanji.map(kanjiCard), `g:${u.id}`].sort());
});
test('азбука: каждый знак показан, прописан и спрошен', () => {
  expect(new Set(course.kana.map(rowId)).size).toBe(course.kana.length);
  for (const r of course.kana) for (let i = 0; i < 3; i++) {
    const l = makeKana(r); l.forEach((e) => verify(e, rowId(r)));
    for (const s of r.signs) { expect(l.some((e) => e.t === 'sign' && e.sign.k === s.k), s.k).toBe(true); expect(l.filter((e) => e.card === signCard(s)).length, s.k).toBeGreaterThanOrEqual(1); }
  }
});
test('повторение строится при любой прочности', () => {
  for (const s of [0, 2, 8, 12, 30, 200]) {
    const p = emptyState() as Progress;
    for (const u of units) { p.lessons[`${u.id}:phrases`] = { n: 1, best: 100, t: 1 }; for (const id of unitCards(u)) p.cards[id] = card(s); }
    for (const r of course.kana) for (const x of r.signs) p.cards[signCard(x)] = card(s);
    const r = makeReview(Object.keys(p.cards), p);
    expect(new Set(r.map((e) => e.card)).size).toBe(Object.keys(p.cards).length);
    r.forEach((e) => verify(e, `review s=${s}`));
  }
  expect(makeReview(['w:нет такого', 'g:u99', 'k:無', 'n:?'], emptyState() as Progress)).toEqual([]);
});
test('проверка уровня, экзамен этапа и речь', () => {
  for (const u of units) for (let i = 0; i < 3; i++) { const l = makeProbe(u); expect(l.length, u.id).toBe(5); l.forEach((e) => verify(e, `probe ${u.id}`)); }
  for (const s of course.stages) { const t = makeStageTest(s); expect(t.length).toBeGreaterThanOrEqual(24); t.forEach((e) => verify(e, s.id)); }
  makeSpeaking(emptyState() as Progress).forEach((e) => verify(e, 'речь'));
});
test('всё, что звучит, есть в списке озвучки', () => { for (const t of every) expect(list.has(keyOf(t)), t).toBe(true); });
test('для каждой записи из списка есть файл', () => { const none = [...list].filter((k) => !existsSync(`public/a/${k}.mp3`)); expect(none.length, `нет файлов: ${none.slice(0, 5)}`).toBe(0); });
test('у каждой награды свой номер', async () => {
  vi.stubGlobal('localStorage', { getItem: () => 'test', setItem: () => {} });
  const { ACHIEVEMENTS } = await import('../src/lib/store');
  expect(new Set(ACHIEVEMENTS.map((a) => a.id)).size).toBe(ACHIEVEMENTS.length);
  // Названия наград по-японски, и у каждого иероглифа есть чтение.
  for (const a of ACHIEVEMENTS) { expect(a.title, a.id).not.toMatch(/[a-zа-яё]/i); expect(a.title.replace(/[一-鿿々]+\[[ぁ-ゖー]+\]/g, ''), a.title).not.toMatch(/[一-鿿]/); }
});

test('наборы: части покрывают все слова, уроки собираются, пропуск складывается в пример', () => {
  expect(wordById.size).toBeGreaterThan(2000);
  expect(new Set(packs.flatMap((k) => PARTS.map((i) => partId(k, i)))).size).toBe(packs.length * 3);
  for (const k of packs) {
    expect(unitIndex.has(k.after), k.id).toBe(true);
    expect(PARTS.flatMap((i) => partWords(k, i))).toEqual(k.words);
    for (const w of k.words) { const [from, len] = w.ex!.at; expect(len, w.id).toBeGreaterThan(0); expect(w.ex!.ja.slice(0, from) + inExample(w) + w.ex!.ja.slice(from + len)).toBe(w.ex!.ja); }
    for (const i of PARTS) for (let n = 0; n < 2; n++) {
      const l = makePack(k, i), now = new Set(partWords(k, i).map((w) => w.id));
      l.forEach((e) => verify(e, partId(k, i)));
      // Каждое новое слово сначала показано, потом спрошено.
      expect(new Set(l.flatMap((e) => (e.t === 'intro' ? [e.word.id] : [])))).toEqual(now);
      for (const id of now) expect(l.filter((e) => e.card === id).length, id).toBeGreaterThanOrEqual(2);
      expect(l.length).toBeLessThanOrEqual(40);
    }
  }
});
test('слова наборов повторяются при любой прочности', () => {
  for (const s of [0, 2, 8, 30]) {
    const p = emptyState() as Progress;
    for (const k of packs) for (const w of k.words) p.cards[w.id] = card(s);
    const r = makeReview(Object.keys(p.cards), p);
    expect(new Set(r.map((e) => e.card)).size).toBe(Object.keys(p.cards).length);
    r.forEach((e) => verify(e, `набор s=${s}`));
  }
  for (const x of speedItems(packs.flatMap((k) => k.words.map((word) => ({ word, place: k }))), 400)) expect(new Set([x.ru, ...x.wrong]).size).toBe(3);
});
test('рассказы встречают слова наборов, темы для рассказа полны', () => {
  const tales = course.stories.filter((s) => s.packs);
  expect(tales.length).toBe(16); expect(course.stories.length).toBe(26);
  for (const s of tales) for (const id of s.packs!) { const k = packs.find((x) => x.id === id)!; expect(k, `${s.id} ${id}`).toBeTruthy(); expect(unitIndex.get(k.after)!, `${s.title}: набор «${k.ru}» позже рассказа`).toBeLessThanOrEqual(unitIndex.get(s.after)!); }
  expect(new Set(course.stories.map((s) => s.id)).size).toBe(course.stories.length);
  for (const t of course.talks) { expect(unitIndex.has(t.after)).toBe(true); expect(makeTalk(t)).toHaveLength(1); expect(t.secs[0]).toBeGreaterThan(t.secs[2]); }
});
test('касание слова: сначала само слово, потом форма', () => {
  const all = Object.assign({}, ...course.stories.map((s) => s.dict), ...units.map((u) => u.dict));
  const ru = (t: string) => tapWord(all, t)?.ru ?? '';
  expect(ru('待[ま]って')).toMatch(/^待つ: ждать/);
  expect(ru('早[はや]く')).toMatch(/^早い/);
  expect(ru('休[やす]み')).not.toMatch(/^休む/); // выходной, а не основа глагола
});
test('фуригана: чтение есть у каждого иероглифа', () => {
  const naked = /[一-鿿々](?![^[\]]*\])/; // иероглиф, после которого не закрывается скобка с чтением
  for (const t of every) { const x = t.replace(/#\d$/, ''); expect(kana(x), x).not.toMatch(/[一-鿿々[\]]/); expect(flat(kana(x)).length, x).toBeGreaterThan(0); }
  for (const u of units) if (naked.test(u.title)) expect(kana(u.title), u.title).not.toMatch(/[一-鿿]/);
});
