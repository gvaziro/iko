import { existsSync, readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { audioKey } from '../shared/hash.js';
import { tight } from '../shared/jp.js';
import { emptyState, mergeState, validState } from '../shared/merge.js';
import { course, units } from '../src/lib/course';
import { activeDays, BOX, boxes, canIce, DEALS, deal, grains, ICE_COST, ITEMS, itemById, km, loot, monday, month, MONTH_GOAL, outfit, owned, ownedCount, pickQuests, pieces, quests, records, SETS, SLOTS, STAKE, stopsAt, trip, week, weekPart, wish, type Kind } from '../src/lib/game';
import { KINDS, lessonId, makeSpeaking, tripAudio, wardrobeAudio } from '../src/lib/lesson';
import { ACHIEVEMENTS, dayKey, dayStats, nextLesson, PALETTES, streak } from '../src/lib/store';
import type { Progress } from '../src/lib/types';
import { hasScene } from '../src/ui/scenes';
import { SKINS, UNDER, WEAR } from '../src/ui/wear';

const st = (o: Partial<Progress> = {}): Progress => ({ ...(emptyState() as Progress), ...o });
const ago = (n: number) => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - n); return dayKey(+d); };
/** Дни: сколько уроков было n дней назад. */
const history = (x: Record<number, number>) => Object.fromEntries(Object.entries(x).map(([n, lessons]) => [ago(Number(n)), { pc: { lessons, xp: 10 * lessons } }])) as Progress['days'];
const range = (a: number, b: number) => Object.fromEntries(Array.from({ length: a - b + 1 }, (_, i) => [b + i, 1]));

test('дорога: остановки идут по возрастанию, у каждой есть картинка и запись', () => {
  expect(course.trip.length).toBe(24);
  expect(course.trip[0].km).toBe(0);
  course.trip.forEach((s, i) => { if (i) expect(s.km).toBeGreaterThan(course.trip[i - 1].km); expect(hasScene(s.scene), s.scene).toBe(true); expect(s.fact.length).toBeGreaterThan(20); });
  expect(new Set(course.trip.map((s) => s.id)).size).toBe(24);
  for (const t of tripAudio()) expect(existsSync(`public/a/${audioKey(tight(t))}.mp3`), t).toBe(true);
});
test('дорога: место и остаток считаются верно на всём пути', () => {
  for (let n = 0; n <= course.trip.at(-1)!.km + 50; n += 7) {
    const t = trip(n);
    expect(t.at.km).toBeLessThanOrEqual(n); expect(t.part).toBeGreaterThanOrEqual(0); expect(t.part).toBeLessThanOrEqual(1);
    if (t.next) { expect(t.next.km).toBeGreaterThan(n); expect(n + t.left).toBe(t.next.km); }
  }
});

test('ни один урок не заперт: следующий всегда идёт за тем, где занимались', () => {
  expect(nextLesson(st())).toMatchObject({ unit: units[0], kind: 'words1' });
  // Начали с середины курса: дальше ведём оттуда, а не возвращаем в начало.
  const p = st({ lessons: { [lessonId(units[20], 'grammar')]: { n: 1, best: 90, t: 5 } } });
  expect(nextLesson(p)!.unit).toBe(units[20]);
  expect(nextLesson(p, { unit: units[20], kind: 'grammar' })).toMatchObject({ unit: units[20], kind: 'phrases' });
  // Прошли последний урок курса: предлагаем пропущенное с начала.
  const end = st({ lessons: Object.fromEntries(KINDS.map((k) => [lessonId(units.at(-1)!, k.kind), { n: 1, best: 90, t: 9 }])) });
  expect(nextLesson(end)).toMatchObject({ unit: units[0], kind: 'words1' });
  const all = st({ skipped: Object.fromEntries(units.map((u) => [u.id, 1])) });
  expect(nextLesson(all)).toBe(null);
  expect(makeSpeaking(st()).length).toBeGreaterThan(0);
});

test('задания дня: по одному из каждой группы и одинаковые на всех устройствах', () => {
  const p = st(), seen = new Set<string>();
  for (let i = 0; i < 60; i++) { const ids = pickQuests(p, ago(i)); expect(ids.length).toBe(3); expect(new Set(ids).size).toBe(3); expect(pickQuests(p, ago(i))).toEqual(ids); ids.forEach((x) => seen.add(x)); }
  expect(seen.has('reviews20')).toBe(false); // новичку ещё нечего повторять
  expect(seen.size).toBeGreaterThan(6);
  const day = ago(0), q = st({ quest: { day, ids: ['lessons2', 'combo10', 'read1'] }, days: { [day]: { pc: { lessons: 1, combo: 7 }, tel: { lessons: 1, combo: 12, read: 1 } } } });
  expect(dayStats(q, day).combo).toBe(12);
  expect(quests(q).map((x) => x.done)).toEqual([true, true, true]);
});

test('рыбки: слияние двух устройств не удваивает награду и не теряет покупку', () => {
  const day = ago(0), base = { days: { [day]: { pc: { xp: 30, grains: 40 } } } };
  const a = st({ ...base, ledger: { [`q:${day}:read1`]: 5, 'buy:ribbon': -20 } }), b = st({ ...base, ledger: { [`q:${day}:read1`]: 5, [`c:${day}`]: 15 } });
  const m = mergeState(a, b) as Progress;
  expect(m).toEqual(mergeState(b, a));
  expect(grains(m)).toBe(40 + 5 + 15 - 20);
  expect(owned(m, 'ribbon')).toBe(true);
  expect(outfit({ ...m, settings: { ...m.settings, wear: { head: 'ribbon', eyes: 'sun' } } })).toEqual(['ribbon']);
  expect(grains(st({ ledger: { 'buy:kabuto': -300 } }))).toBe(0);
});
test('испорченный прогресс не принимается', () => {
  const p = st({ days: history({ 0: 1 }) });
  expect(validState(p)).toBe(true); expect(km(p)).toBe(10); expect(quests(p).length).toBe(3);
  const { ledger: _l, ...old } = p as Progress & Record<string, unknown>;
  expect(validState(old as never)).toBe(false); expect(validState({ ...p, ledger: { x: 'y' } } as never)).toBe(false);
});

test('гардероб: наборы полные, особые вещи не продаются, у всего есть запись голоса', () => {
  expect(new Set(ITEMS.map((x) => x.id)).size).toBe(ITEMS.length);
  expect(SLOTS.every(([s]) => ITEMS.some((x) => x.slot === s)) && ITEMS.every((x) => SLOTS.some(([s]) => s === x.slot))).toBe(true);
  for (const s of SETS) {
    expect(pieces(s.id).length, s.id).toBe(3); expect(pieces(s.id).every((x) => x.cost > 0), s.id).toBe(true);
    expect(new Set(pieces(s.id).map((x) => x.slot)).size, s.id).toBe(3); // три вещи набора можно надеть разом
    expect(ITEMS.filter((x) => x.prize === s.id).map((x) => x.slot), s.id).toEqual(['skin']);
  }
  expect(ITEMS.filter((x) => x.month).map((x) => x.month).sort((a, b) => a! - b!)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  for (const x of ITEMS) { expect(x.cost > 0, x.id).toBe(!x.prize && !x.month && !x.ach); if (x.ach) expect(ACHIEVEMENTS.some((a) => a.id === x.ach), x.ach).toBe(true); }
  for (const t of wardrobeAudio()) expect(existsSync(`public/a/${audioKey(tight(t))}.mp3`), t).toBe(true);
});
test('гардероб: расцветка за набор, вещь месяца и вещь за награду', () => {
  const s = SETS[0], prize = ITEMS.find((x) => x.prize === s.id)!, led = Object.fromEntries(pieces(s.id).map((x) => [`buy:${x.id}`, 0]));
  expect(owned(st({ ledger: led }), prize.id)).toBe(true);
  expect(owned(st({ ledger: Object.fromEntries(Object.entries(led).slice(1)) }), prize.id)).toBe(false);
  const ach = ITEMS.find((x) => x.ach)!;
  expect(owned(st(), ach.id)).toBe(false); expect(owned(st({ ach: { [ach.ach!]: 1 } }), ach.id)).toBe(true);
  const q = (n: number, ym = '2026-06') => Object.fromEntries(Array.from({ length: n }, (_, i) => [`q:${ym}-${String(1 + Math.floor(i / 3)).padStart(2, '0')}:${'abc'[i % 3]}`, 5]));
  expect(month(st({ ledger: q(MONTH_GOAL - 1) }), '2026-06-10')).toMatchObject({ have: MONTH_GOAL - 1, done: false, left: 21 });
  expect(month(st({ ledger: q(MONTH_GOAL) }), '2026-06-30')).toMatchObject({ done: true, left: 1 });
  // Вещь остаётся и через год, а задания разных лет не складываются.
  expect(month(st({ ledger: q(MONTH_GOAL) }), '2027-06-01')).toMatchObject({ have: 0, done: true });
  expect(month(st({ ledger: { ...q(12), ...q(12, '2027-06') } }), '2027-06-20').done).toBe(false);
  expect(wish(st({ settings: { ...st().settings, wish: 'ribbon' } }))).toMatchObject({ part: 0 });
  expect(wish(st({ ledger: { 'buy:ribbon': 0 }, settings: { ...st().settings, wish: 'ribbon' } }))).toBe(null);
});
test('сундуки: выводятся из занятий, открываются один раз и одинаково на всех устройствах', () => {
  expect(boxes(st())).toEqual([]);
  const day = ago(0), p = st({ days: history(range(6, 0)), ledger: { [`c:${day}`]: 0, [`c:${ago(1)}`]: 15 } });
  expect(activeDays(p)).toBe(7);
  const keys = boxes(p).map((b) => b.key);
  expect(keys).toContain(day); expect(keys).toContain('seven:1');
  expect(keys).not.toContain(ago(1)); // за этот день рыбки уже выданы по старым правилам
  expect(new Set(keys).size).toBe(keys.length);
  for (const b of boxes(p)) expect(`o:${b.kind[0]}:${b.key}`.length).toBeLessThanOrEqual(60);
  const a = { ...p, ledger: { ...p.ledger, [`o:w:${day}`]: 14 } }, b = { ...p, ledger: { ...p.ledger, [`o:w:${day}`]: 0, 'buy:ribbon': 0 } }, m = mergeState(a, b) as Progress;
  expect(validState(a)).toBe(true);
  expect(boxes(m).some((x) => x.key === day)).toBe(false);
  expect(owned(m, 'ribbon')).toBe(true);
  const u = units[0], gold = Object.fromEntries(KINDS.map((k) => [lessonId(u, k.kind), { best: 100, n: 1, t: 1 }])) as Progress['lessons'];
  expect(boxes(st({ lessons: gold })).map((x) => x.key)).toContain(`unit:${u.id}`);
  expect(boxes(st({ lessons: { ...gold, [lessonId(u, KINDS[0].kind)]: { best: 90, n: 1, t: 1 } } }))).toEqual([]);
});
test('сундуки: без повторов, с обещанной редкостью и вещью хотя бы раз из трёх', () => {
  let seed = 7; const rnd = () => ((seed = (seed * 48271) % 2147483647) - 1) / 2147483646;
  const forSale = ITEMS.filter((x) => x.cost > 0).length;
  for (const kind of ['wood', 'red', 'gold'] as Kind[]) {
    let p = st(); const hits: boolean[] = [];
    for (let i = 0; i < 260; i++) {
      const left = ITEMS.filter((x) => x.cost > 0 && !owned(p, x.id)), got = loot(p, kind, rnd);
      if (got.item) { expect(owned(p, got.item.id), got.item.id).toBe(false); expect(got.item.cost).toBeGreaterThan(0); }
      else expect(got.grains).toBeGreaterThanOrEqual(10);
      if (got.item && left.some((x) => BOX[kind].odds[x.rarity - 1] > 0)) expect(BOX[kind].odds[got.item.rarity - 1], `${kind}: ${got.item.id}`).toBeGreaterThan(0);
      if (kind === 'wood' && left.some((x) => x.rarity < 4)) hits.push(!!got.item); else if (kind !== 'wood' && left.length) expect(got.item, kind).toBeTruthy();
      p = { ...p, ledger: { ...p.ledger, [`o:${kind[0]}:${i}`]: got.grains, ...(got.item ? { [`buy:${got.item.id}`]: 0 } : {}) } };
    }
    if (kind === 'wood') for (let n = 3; n <= hits.length; n += 3) expect(hits.slice(0, n).filter(Boolean).length, `из ${n}`).toBeGreaterThanOrEqual(n / 3);
    else expect(ITEMS.filter((x) => x.cost > 0 && owned(p, x.id)).length, kind).toBe(forSale);
    expect(ownedCount(p)).toBeLessThanOrEqual(ITEMS.length);
  }
});
test('неделя, рекорды и запасная заморозка', () => {
  expect(monday('2026-12-17')).toBe('2026-12-14'); expect(monday('2026-12-14')).toBe('2026-12-14'); expect(monday('2026-12-20')).toBe('2026-12-14'); expect(monday('2027-01-01')).toBe('2026-12-28');
  expect([0, 75, 200, 400, 900].map(weekPart)).toEqual([0, 1 / 3, 2 / 3, 1, 1]);
  const p = st({ days: { '2026-12-13': { pc: { xp: 90, combo: 12 } }, '2026-12-14': { pc: { xp: 50, combo: 7 } }, '2026-12-17': { pc: { xp: 40 }, tel: { xp: 10 } } } as Progress['days'] });
  expect(week(p, '2026-12-17')).toMatchObject({ have: 100, left: 100 });
  expect(records(p)).toEqual({ day: 90, week: 100, combo: 12 });
  expect(records(p, '2026-12-13').day).toBe(50);
  const rich = st({ days: { [ago(0)]: { pc: { lessons: 1, xp: 10, grains: ICE_COST } } } as Progress['days'] }), more = { ...rich, ledger: { [`ice:${ago(0)}`]: -ICE_COST } };
  expect(canIce(rich)).toBe(true); expect(streak(more).hold).toBe(streak(rich).hold + 1);
  expect(canIce(more)).toBe(false); expect(grains(more)).toBe(grains(rich) - ICE_COST);
});

test('серия: заморозка, а потом возврат двумя уроками', () => {
  expect(streak(st({ days: history(range(4, 0)) }))).toMatchObject({ run: 5, today: true, rescue: null });
  // Одна заморозка есть сразу, она закрывает первый пропуск.
  expect(streak(st({ days: history({ ...range(5, 3), 1: 1 }) })).run).toBe(4);
  // Второй пропуск подряд закрывать нечем: сегодня серию можно вернуть двумя уроками.
  const gap = { ...range(8, 5), 3: 1, 2: 1 };
  const s = streak(st({ days: history(gap) }));
  expect(s.rescue).toEqual({ run: 6, left: 2 });
  expect(streak(st({ days: history({ ...gap, 0: 1 }) })).rescue).toEqual({ run: 6, left: 1 });
  const back = streak(st({ days: history({ ...gap, 0: 2 }) }));
  expect(back.run).toBe(7); expect(back.rescue).toBe(null);
});
test('уговор: считает дни, а после пропуска тихо заканчивается', () => {
  const bet = (n: number, days: Progress['days']) => deal(st({ days, ledger: { [`bet:${ago(n)}:7`]: -STAKE } }));
  expect(bet(3, history(range(3, 0)))).toMatchObject({ n: 7, done: 4, back: DEALS[0].back });
  expect(bet(6, history(range(6, 0)))!.done).toBe(7);
  expect(bet(2, history({ 2: 1 }))).not.toBe(null); // пропуск закрыла заморозка
  expect(bet(6, history({ 6: 1, 0: 1 }))).toBe(null);
  expect(deal(st({ days: history(range(6, 0)), ledger: { [`bet:${ago(6)}:7`]: -STAKE, [`win:${ago(6)}:7`]: 60 } }))).toBe(null);
});

test('каждую вещь можно нарисовать, у каждой темы есть свои цвета', () => {
  const css = readFileSync('src/styles.css', 'utf8');
  for (const x of ITEMS) expect(x.slot === 'skin' ? x.id in SKINS : x.id in WEAR || x.id in UNDER, x.id).toBe(true);
  for (const id of [...Object.keys(SKINS), ...Object.keys(WEAR), ...Object.keys(UNDER)]) expect(itemById.has(id), id).toBe(true);
  expect(stopsAt(0).length).toBe(1);
  const look = (sel: string) => Object.fromEntries([...css.slice(css.indexOf(`${sel} { --bg`)).split('}')[0].matchAll(/--([\w-]+): (#[0-9a-f]{6})/g)].map((m) => [m[1], m[2]]));
  const lum = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((a, v, i) => a + v * [0.2126, 0.7152, 0.0722][i], 0);
  const contrast = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
  for (const c of PALETTES) for (const dark of [false, true]) {
    const v = look(`[data-color='${c.id}']${dark ? "[data-theme='dark']" : ''}`), name = `${c.id} ${dark ? 'dark' : 'light'}`;
    expect(v.bg, name).toBe(c.bg[dark ? 1 : 0]);
    for (const [text, back] of [['ink', 'bg'], ['ink', 'card'], ['ink', 'soft'], ['muted', 'bg'], ['muted', 'card'], ['muted', 'soft'], ['accent-ink', 'bg'], ['accent-ink', 'card'], ['accent-ink', 'soft'], ['hero-ink', 'hero'], ['cta-ink', 'cta'], ['sun-ink', 'sun'], ['red', 'card'], ['green', 'card']]) expect(contrast(v[text], v[back]), `${name}: ${text} на ${back}`).toBeGreaterThanOrEqual(4.5);
    expect(contrast('#ffffff', v.accent), name).toBeGreaterThanOrEqual(4.5);
  }
});
