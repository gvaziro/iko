import { course, units } from './course';
import { dayKey, dayStats, getProgress, setDone, streak, totals, unitDone, unitGold, update } from './store';
import type { DayStats, Item, Progress, Slot, Stop } from './types';

// ——— дорога домой ———
// Очки за занятия и есть километры. Кошка Моти идёт с Окинавы домой, на Хоккайдо.
export const km = (p: Progress) => totals(p).xp;
export const stopsAt = (n: number) => course.trip.filter((s) => s.km <= n);
export function trip(n: number): { at: Stop; next?: Stop; part: number; left: number } {
  const at = stopsAt(n).at(-1)!, next = course.trip[course.trip.indexOf(at) + 1];
  return { at, next, part: next ? (n - at.km) / (next.km - at.km) : 1, left: next ? next.km - n : 0 };
}

// ——— рыбки ———
const GIFT = 10; // за награду и за каждую новую остановку
export const grains = (p: Progress) => Math.max(0, totals(p).grains + Object.values(p.ledger).reduce((a, x) => a + x, 0) + GIFT * Object.keys(p.ach).length + GIFT * (stopsAt(km(p)).length - 1));
const post = (key: string, n: number) => { const p = getProgress(); if (!(key in p.ledger)) update({ ledger: { ...p.ledger, [key]: n } }); };

// ——— гардероб ———
export const ITEMS: Item[] = course.wardrobe.items, SETS = course.wardrobe.sets;
export const itemById = new Map(ITEMS.map((x) => [x.id, x]));
export const SLOTS: [Slot, string][] = [['skin', 'Окрас'], ['head', 'Голова'], ['eyes', 'Глаза'], ['neck', 'Шея'], ['back', 'Спина'], ['paw', 'Лапка'], ['feet', 'Ступни'], ['pet', 'Рядом']];
export const RARITY = ['', 'обычная', 'редкая', 'особая', 'легендарная'];
export const MONTHS = ['январь', 'февраль', 'март', 'апрель', 'май', 'июнь', 'июль', 'август', 'сентябрь', 'октябрь', 'ноябрь', 'декабрь'];
export const pieces = (set: string) => ITEMS.filter((x) => x.set === set);
/** Особые вещи нигде не записаны: они твои, пока выполнено условие. Поэтому на всех устройствах одинаково. */
export function owned(p: Progress, id: string): boolean {
  const x = itemById.get(id);
  return !!x && (`buy:${id}` in p.ledger || (x.prize ? setDone(p, x.prize) : x.ach ? !!p.ach[x.ach] : x.month ? (monthDone(p).get(x.month) ?? 0) >= MONTH_GOAL : false));
}
export const ownedCount = (p: Progress) => ITEMS.filter((x) => owned(p, x.id)).length;
export function buy(x: Item): boolean {
  const p = getProgress();
  if (!x.cost || owned(p, x.id) || grains(p) < x.cost) return false;
  const { wish, ...set } = p.settings;
  update({ ledger: { ...p.ledger, [`buy:${x.id}`]: -x.cost }, settings: { ...set, ...(wish && wish !== x.id ? { wish } : {}), wear: { ...p.settings.wear, [x.slot]: x.id }, t: Date.now() } });
  return true;
}
/** Надеть или снять. Показываем только свои вещи: настройки могли прийти с другого устройства раньше покупки. */
export function wear(x: Item) {
  const p = getProgress(), { [x.slot]: now, ...rest } = p.settings.wear;
  update({ settings: { ...p.settings, wear: now === x.id ? rest : { ...rest, [x.slot]: x.id }, t: Date.now() } });
}
export const outfit = (p: Progress) => Object.values(p.settings.wear).filter((id): id is string => !!id && owned(p, id));
/** Наряд наугад из своих вещей. */
export function mixUp() {
  const p = getProgress(), next: Partial<Record<Slot, string>> = {};
  for (const [slot] of SLOTS) { const mine = ITEMS.filter((x) => x.slot === slot && owned(p, x.id)), x = mine[Math.floor(Math.random() * (mine.length + 1))]; if (x) next[slot] = x.id; }
  update({ settings: { ...p.settings, wear: next, t: Date.now() } });
}
/** Вещь, на которую копим: сколько на неё уже есть. */
export function wish(p: Progress): { item: Item; part: number; left: number } | null {
  const item = itemById.get(p.settings.wish ?? '');
  if (!item?.cost || owned(p, item.id)) return null;
  const have = grains(p);
  return { item, part: Math.min(1, have / item.cost), left: Math.max(0, item.cost - have) };
}

// ——— вещь месяца ———
// За 20 выполненных заданий дня в календарном месяце. Не вышло, вещь вернётся через год.
export const MONTH_GOAL = 20;
const monthCache = new WeakMap<object, Map<number, number>>();
/** Лучший результат каждого месяца за все годы. */
function monthDone(p: Progress) {
  let m = monthCache.get(p.ledger);
  if (!m) {
    const n = new Map<string, number>();
    for (const k of Object.keys(p.ledger)) if (k.startsWith('q:')) n.set(k.slice(2, 9), (n.get(k.slice(2, 9)) ?? 0) + 1);
    m = new Map();
    for (const [ym, v] of n) { const i = Number(ym.slice(5)); m.set(i, Math.max(m.get(i) ?? 0, v)); }
    monthCache.set(p.ledger, m);
  }
  return m;
}
export function month(p: Progress, day = dayKey()) {
  const ym = day.slice(0, 7), [y, m] = ym.split('-').map(Number), item = ITEMS.find((x) => x.month === m)!;
  return { item, name: MONTHS[m - 1], have: Object.keys(p.ledger).filter((k) => k.startsWith(`q:${ym}`)).length, goal: MONTH_GOAL, left: new Date(y, m, 0).getDate() - Number(day.slice(8)) + 1, done: owned(p, item.id) };
}

// ——— неделя ———
// Километры с понедельника по воскресенье, на дорожке три сундука.
export const WEEK: { km: number; kind: Kind }[] = [{ km: 75, kind: 'wood' }, { km: 200, kind: 'red' }, { km: 400, kind: 'gold' }];
export const monday = (day: string) => { const d = new Date(`${day}T12:00:00`); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return dayKey(+d); };
function weeks(p: Progress) {
  const w = new Map<string, number>();
  for (const d of Object.keys(p.days)) { const m = monday(d); w.set(m, (w.get(m) ?? 0) + dayStats(p, d).xp); }
  return w;
}
export function week(p: Progress, day = dayKey()) {
  const have = weeks(p).get(monday(day)) ?? 0, next = WEEK.find((x) => x.km > have);
  return { have, next, left: next ? next.km - have : 0, part: weekPart(have) };
}
/** Место на дорожке от 0 до 1. Сундуки стоят на равном расстоянии, хотя километров до них разное число. */
export function weekPart(have: number) {
  const i = WEEK.findIndex((x) => x.km > have), from = i > 0 ? WEEK[i - 1].km : 0;
  return i < 0 ? 1 : (i + (have - from) / (WEEK[i].km - from)) / WEEK.length;
}

// ——— сундуки ———
// Их дают только за занятия: купить сундук нельзя ни за рыбок, ни за деньги.
export type Kind = 'wood' | 'red' | 'gold';
export type Box = { key: string; kind: Kind; why: string };
export const BOX: Record<Kind, { ru: string; about: string; odds: [number, number, number, number] }> = {
  wood: { ru: 'Деревянный сундук', about: 'Вещь в двух сундуках из пяти, в самом первом она есть всегда. На каждые три сундука приходится хотя бы одна вещь. В остальных 10–25 рыбок.', odds: [70, 27, 3, 0] },
  red: { ru: 'Лаковый сундук', about: 'Вещь всегда: редкая, особая или легендарная.', odds: [0, 70, 26, 4] },
  gold: { ru: 'Золотой сундук', about: 'Особая или легендарная вещь и 30 рыбок.', odds: [0, 0, 75, 25] },
};
const boxKey = (b: Box) => `o:${b.kind[0]}:${b.key}`;
export const SEVEN = 7;
export const activeDays = (p: Progress) => Object.keys(p.days).filter((d) => { const s = dayStats(p, d); return s.lessons + s.reviews > 0; }).length;
const boxCache = new WeakMap<Progress, Box[]>();
/** Сундуки, которые заработаны, но ещё не открыты. Список каждый раз выводится из прогресса, поэтому потерять сундук нельзя. */
export function boxes(p: Progress): Box[] {
  const ready = boxCache.get(p);
  if (ready) return ready;
  const all: Box[] = [], add = (key: string, kind: Kind, why: string) => all.push({ key, kind, why }), n = km(p);
  for (const k of Object.keys(p.ledger)) if (k.startsWith('c:') && p.ledger[k] === 0) add(k.slice(2), 'wood', 'За все задания дня');
  course.trip.forEach((s, i) => { if (i && s.km <= n) add(`stop:${s.id}`, i % 8 === 0 || i === course.trip.length - 1 ? 'gold' : i % 4 === 0 ? 'red' : 'wood', `Остановка: ${s.ru}`); });
  for (const [m, have] of weeks(p)) WEEK.forEach((x, i) => { if (have >= x.km) add(`week:${m}:${i}`, x.kind, `${x.km} км за неделю`); });
  for (let i = 1; i <= Math.floor(activeDays(p) / SEVEN); i++) add(`seven:${i}`, 'red', `${i * SEVEN} дней занятий`);
  for (const u of units) if (unitGold(p, u)) add(`unit:${u.id}`, 'red', `Тема «${u.ru}» без ошибок`);
  for (const s of course.stages) if (s.units.every((u) => unitDone(p, u))) add(`stage:${s.id}`, 'gold', `Этап «${s.title}» пройден`);
  const rank = { wood: 0, red: 1, gold: 2 }, left = all.filter((b) => !(boxKey(b) in p.ledger)).sort((a, b) => rank[a.kind] - rank[b.kind]);
  boxCache.set(p, left);
  return left;
}
export type Loot = { item?: Item; grains: number };
/** Что внутри. Повторов не бывает, а вещи из начатых наборов выпадают вдвое чаще. */
export function loot(p: Progress, kind: Kind, rnd: () => number = Math.random): Loot {
  const left = ITEMS.filter((x) => x.cost > 0 && !owned(p, x.id)), odds = BOX[kind].odds;
  if (kind === 'wood') {
    const opened = Object.keys(p.ledger).filter((k) => k.startsWith('o:w:')), lucky = opened.filter((k) => p.ledger[k] === 0).length;
    // Самый первый сундук всегда с вещью, дальше вещей не меньше трети от всех открытых.
    if (opened.length && lucky >= Math.floor((opened.length + 1) / 3) && rnd() >= 0.4) return { grains: 10 + Math.floor(rnd() * 16) };
  }
  const begun = new Set(ITEMS.filter((x) => x.set && owned(p, x.id)).map((x) => x.set));
  const can = odds.map((w, i) => (w && left.some((x) => x.rarity === i + 1) ? w : 0));
  let at = rnd() * can.reduce((a, w) => a + w, 0), r = can.findIndex((w) => (at -= w) < 0);
  // Всё такой редкости уже собрано: из дорогих сундуков отдаём лучшее, что осталось.
  if (r < 0 && kind !== 'wood') r = Math.max(-1, ...left.map((x) => x.rarity - 1));
  if (r < 0) return { grains: { wood: 25, red: 60, gold: 150 }[kind] };
  const pool = left.filter((x) => x.rarity === r + 1).flatMap((x) => (x.set && begun.has(x.set) ? [x, x] : [x]));
  return { item: pool[Math.floor(rnd() * pool.length)], grains: kind === 'gold' ? 30 : 0 };
}
export function openBox(b: Box): Loot | null {
  const p = getProgress();
  if (boxKey(b) in p.ledger) return null;
  const x = loot(p, b.kind);
  update({ ledger: { ...p.ledger, [boxKey(b)]: x.grains, ...(x.item ? { [`buy:${x.item.id}`]: 0 } : {}) } });
  return x;
}

// ——— рекорды ———
export function records(p: Progress, skip = '') {
  const out = { day: 0, week: Math.max(0, ...weeks(p).values()), combo: 0 };
  for (const d of Object.keys(p.days)) if (d !== skip) { const s = dayStats(p, d); out.day = Math.max(out.day, s.xp); out.combo = Math.max(out.combo, s.combo); }
  return out;
}

// ——— запасная заморозка ———
export const ICE_COST = 60;
export const canIce = (p: Progress) => Object.keys(p.days).length > 0 && streak(p).hold < 2 && !(`ice:${dayKey()}` in p.ledger) && grains(p) >= ICE_COST;
export function buyIce(): boolean {
  if (!canIce(getProgress())) return false;
  post(`ice:${dayKey()}`, -ICE_COST);
  return true;
}

// ——— задания дня ———
export type Quest = { id: string; icon: string; title: string; goal: number; now: (d: DayStats) => number };
const Q = (id: string, icon: string, title: string, goal: number, now: Quest['now'], ok?: (p: Progress) => boolean) => ({ id, icon, title, goal, now, ok });
/** По одному из каждой группы: лёгкое, на память и что-нибудь необычное. Так день не превращается в беготню за очками. */
const POOL = [
  [Q('lessons2', 'path', 'Пройти 2 урока', 2, (d) => d.lessons), Q('km40', 'map', 'Пройти 40 км', 40, (d) => d.xp), Q('words8', 'words1', 'Узнать 8 новых слов', 8, (d) => d.words)],
  [Q('reviews20', 'practice', 'Повторить 20 карточек', 20, (d) => d.reviews, (p) => Object.keys(p.cards).length >= 20), Q('combo10', 'final', '10 верных ответов подряд', 10, (d) => d.combo), Q('perfect1', 'star', 'Урок без единой ошибки', 1, (d) => d.perfect)],
  [Q('read1', 'book', 'Прочитать рассказ или главу', 1, (d) => d.read), Q('speak5', 'mic', 'Сказать вслух 5 фраз', 5, (d) => d.speak, (p) => p.settings.speak), Q('verbs1', 'grammar', 'Потренировать формы', 1, (d) => d.verbs), Q('kanji1', 'kanji', 'Пройти урок иероглифов или каны', 1, (d) => d.kanji)],
];
const questById = new Map<string, Quest>(POOL.flat().map((q) => [q.id, q]));
export const QUEST_GIFT = 5;
export const GOLD_GIFT = 3; // за верный с первого раза ответ в золотом задании
const dice = (s: string) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return (h ^ (h >>> 15)) >>> 0; };
export function pickQuests(p: Progress, day: string): string[] {
  return POOL.map((g, i) => { const can = g.filter((q) => !q.ok || q.ok(p)); return can[dice(`${day}:${i}`) % can.length].id; });
}
export function quests(p: Progress, day = dayKey()) {
  const ids = p.quest.day === day ? p.quest.ids : pickQuests(p, day), d = dayStats(p, day);
  return ids.flatMap((id) => questById.get(id) ?? []).map((q) => ({ ...q, have: Math.min(q.goal, q.now(d)), done: q.now(d) >= q.goal }));
}
/** Список на день записываем сразу: иначе он сменился бы посреди дня, когда открылось новое задание. */
export function fixQuests() { const p = getProgress(), day = dayKey(); if (p.quest.day !== day) update({ quest: { day, ids: pickQuests(p, day) } }); }

// ——— уговор ———
// Ставишь рыбок на то, что не пропустишь N дней. Заморозки считаются, а проигрыш проходит тихо.
export const DEALS = [{ n: 7, back: 60 }, { n: 14, back: 130 }, { n: 30, back: 300 }];
export const STAKE = 20;
export function deal(p: Progress): { key: string; n: number; back: number; done: number } | null {
  const key = Object.keys(p.ledger).filter((k) => k.startsWith('bet:')).sort((a, b) => a.slice(4, 14).localeCompare(b.slice(4, 14))).at(-1);
  if (!key || key.replace('bet:', 'win:') in p.ledger) return null;
  const n = Number(key.split(':')[2]), { frozen } = streak(p), today = dayKey();
  const cur = new Date(`${key.slice(4, 14)}T12:00:00`);
  let done = 0;
  for (let k = dayKey(+cur); k <= today && done < n; cur.setDate(cur.getDate() + 1), k = dayKey(+cur)) {
    const d = dayStats(p, k);
    if (d.lessons + d.reviews > 0 || frozen.has(k)) done++;
    else if (k !== today) return null;
  }
  return { key, n, back: DEALS.find((x) => x.n === n)?.back ?? 0, done };
}
export function makeDeal(n: number): boolean {
  const p = getProgress();
  if (deal(p) || grains(p) < STAKE) return false;
  post(`bet:${dayKey()}:${n}`, -STAKE);
  return true;
}

/** После занятия раздаём награды за задания и уговор. Возвращаем, что случилось, чтобы показать в финале урока. */
export function settle() {
  const got: { text: string; n: number }[] = [];
  const day = dayKey(), q = quests(getProgress(), day);
  for (const x of q) if (x.done && !(`q:${day}:${x.id}` in getProgress().ledger)) { post(`q:${day}:${x.id}`, QUEST_GIFT); got.push({ text: x.title, n: QUEST_GIFT }); }
  if (q.length && q.every((x) => x.done) && !(`c:${day}` in getProgress().ledger)) post(`c:${day}`, 0); // ноль значит «сундук»
  const b = deal(getProgress());
  if (b && b.done >= b.n) { post(b.key.replace('bet:', 'win:'), b.back); got.push({ text: `Уговор на ${b.n} дней выполнен`, n: b.back }); }
  return got;
}
