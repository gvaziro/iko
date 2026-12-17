import { expect, test } from 'vitest';
import { emptyState, mergeState, validState } from '../shared/merge.js';
import { rate } from '../src/lib/srs';
import type { Progress } from '../src/lib/types';

const DAY = 86400000;
const st = (o: Partial<Progress>): Progress => ({ ...(emptyState() as Progress), ...o });
const card = (lr: number, s = 1) => ({ due: lr + DAY, s, d: 5, r: 1, l: 0, st: 2, lr });

const a = st({ cards: { 'w:a': card(10), 'w:b': card(50) }, days: { '2026-01-01': { pc: { xp: 10, ms: 5 } } }, lessons: { 'u01:words1': { n: 2, best: 80, t: 5 } } });
const b = st({ cards: { 'w:b': card(20), 'w:c': card(5) }, days: { '2026-01-01': { tel: { xp: 7 }, pc: { xp: 4, ms: 9 } } }, lessons: { 'u01:words1': { n: 1, best: 95, t: 3 } } });
test('слияние не теряет данные и не зависит от порядка', () => {
  const m = mergeState(a, b);
  expect(mergeState(b, a)).toEqual(m);
  expect(mergeState(m, b)).toEqual(m);
  expect(mergeState(m, m)).toEqual(m);
  expect(Object.keys(m.cards).sort()).toEqual(['w:a', 'w:b', 'w:c']);
  expect(m.cards['w:b'].lr).toBe(50);
  expect(m.days['2026-01-01']).toEqual({ pc: { xp: 10, ms: 9 }, tel: { xp: 7 } });
  expect(m.lessons['u01:words1']).toEqual({ n: 2, best: 95, t: 3 });
});
test('сброс побеждает старые данные', () => { const r = st({ epoch: 1 }); expect(mergeState(a, r)).toBe(r); expect(mergeState(r, a)).toBe(r); });
test('проверка формы', () => {
  expect(validState(a)).toBe(true);
  for (const x of [null, 5, {}, { ...a, cards: { x: 1 } }, { ...a, days: { bad: {} } }, { ...a, epoch: -1 }]) expect(!!validState(x as never)).toBe(false);
});
test('интервалы растут при верных ответах и падают при ошибке', () => {
  let t = +new Date('2026-01-01T10:00:00'), c = rate(undefined, 0, t);
  expect(c.due - t).toBeGreaterThan(0.5 * DAY);
  const gaps: number[] = [];
  for (let i = 0; i < 6; i++) { t = c.due + 3 * 3600000; const n = rate(c, 0, t); gaps.push(n.due - t); c = n; }
  for (let i = 1; i < gaps.length; i++) if (gaps[i - 1] < 100 * DAY) expect(gaps[i]).toBeGreaterThan(gaps[i - 1]);
  expect(gaps.at(-1)!).toBeGreaterThan(30 * DAY);
  const bad = rate(c, 1, c.due + 3600000);
  expect(bad.s).toBeLessThan(c.s);
  expect(bad.due - c.due).toBeLessThan(20 * DAY);
  expect(bad.l).toBe(c.l + 1);
});
