import { fsrs, Rating, State, type Card as FCard, type Grade } from 'ts-fsrs';
import type { Card, Progress } from './types';

// Цель: вспомнить 90% карточек в день повторения. Шаги в минутах отключены,
// потому что внутри урока слово и так повторяется несколько раз.
const f = fsrs({ request_retention: 0.9, enable_short_term: false, enable_fuzz: true, maximum_interval: 180 });

const DAY = 86400000;
const toF = (c: Card): FCard => ({
  due: new Date(c.due), stability: c.s, difficulty: c.d, reps: c.r, lapses: c.l, state: c.st as State,
  last_review: new Date(c.lr), scheduled_days: Math.max(0, Math.round((c.due - c.lr) / DAY)), learning_steps: 0,
} as FCard);

export function rate(card: Card | undefined, misses: number, now = Date.now()): Card {
  const g: Grade = misses === 0 ? Rating.Good : misses === 1 ? (card ? Rating.Again : Rating.Hard) : Rating.Again;
  const base = card ? toF(card) : ({ due: new Date(now), stability: 0, difficulty: 0, reps: 0, lapses: 0, state: State.New, scheduled_days: 0, learning_steps: 0 } as unknown as FCard);
  const { card: c } = f.next(base, new Date(now), g);
  return { due: startOfDay(+c.due), s: round(c.stability), d: round(c.difficulty), r: c.reps, l: c.lapses, st: c.state, lr: now };
}
const round = (x: number) => Math.round(x * 1000) / 1000;

/** Слово доступно с начала дня (4 утра), а не с точного часа прошлого занятия. */
export function startOfDay(t: number) {
  const d = new Date(t);
  if (d.getHours() < 4) d.setDate(d.getDate() - 1);
  d.setHours(4, 0, 0, 0);
  return +d;
}

/** Карточка для материала, который ученик знал до курса: проверим её в ближайшие две недели. */
export function known(i: number, now = Date.now()): Card {
  const days = 2 + (i % 12);
  return { due: startOfDay(now + days * DAY), s: 10, d: 5, r: 1, l: 0, st: State.Review, lr: now };
}

/** Карточку удалённого своего слова может вернуть другое устройство, поэтому смотрим на само слово. */
const alive = (p: Progress) => ([id]: [string, Card]) => !id.startsWith('m:') || (!!p.own[id] && !p.own[id].del);

export const dueCards = (p: Progress, now = Date.now()) =>
  Object.entries(p.cards).filter(alive(p)).filter(([, c]) => c.due <= now).sort((a, b) => a[1].due - b[1].due || a[1].s - b[1].s).map(([id]) => id);

export const weakCards = (p: Progress, n: number) =>
  Object.entries(p.cards).filter(alive(p)).sort((a, b) => a[1].s - b[1].s || b[1].l - a[1].l).slice(0, n).map(([id]) => id);

/** 0..4: насколько прочно слово сидит в памяти. */
export const strength = (c?: Card) => (!c ? 0 : c.s < 4 ? 1 : c.s < 15 ? 2 : c.s < 45 ? 3 : 4);
export const isLearned = (c?: Card) => !!c && c.s >= 15;
