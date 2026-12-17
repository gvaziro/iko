import { get, set, del } from 'idb-keyval';
import { useEffect, useState } from 'preact/hooks';
import { emptyState, mergeState, validState } from '../../shared/merge.js';
import { bare, ruby } from '../../shared/jp.js';
import { dueCards, isLearned, known, rate, startOfDay } from './srs';
import { course, packs, unitById, unitIndex, units, wordById } from './course';
import { strip } from './text';
import { KINDS, lessonId, partId, PARTS, rowId, signCard, storyId, unitCards } from './lesson';
import type { DayStats, KanaRow, LessonKind, Own, Pack, Palette, Progress, Settings, Story, Talk, Unit } from './types';

export type Account = { id: string; name: string };
export type SyncStatus = 'off' | 'ok' | 'busy' | 'offline' | 'login';

let progress: Progress = emptyState();
let account: Account | null = null;
let sync: SyncStatus = 'off';
let device = '';
let fresh: string[] = []; // новые достижения, которые ещё не показали

const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
export function useStore() {
  const [, tick] = useState(0);
  useEffect(() => { const l = () => tick((n) => n + 1); listeners.add(l); return () => void listeners.delete(l); }, []);
  return { p: progress, account, sync };
}
export const getProgress = () => progress;

const slot = () => `progress:${account?.id ?? 'guest'}`;
const save = () => set(slot(), progress).catch(() => {});

export async function init() {
  device = localStorage.getItem('device') || '';
  if (!device) { device = crypto.randomUUID().slice(0, 8); localStorage.setItem('device', device); }
  account = (await get<Account>('account')) ?? null;
  progress = fill(await get<Progress>(slot()));
  sync = account ? 'busy' : 'off';
  applyTheme();
  navigator.storage?.persist?.().catch(() => {}); // просим браузер не вычищать прогресс
  addEventListener('online', () => void syncNow());
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') void pickUp(); });
  void syncNow();
}
/** Приложение могло быть открыто ещё в одной вкладке: забираем то, что сохранила она. */
async function pickUp() {
  const s = await get<Progress>(slot()).catch(() => undefined);
  if (s) progress = fill(mergeState(progress, s));
  emit();
  void syncNow();
}
const fill = (s?: Progress): Progress => {
  const e = emptyState();
  return s ? { ...e, ...s, settings: { ...e.settings, ...s.settings } } : e;
};

export function update(patch: Partial<Progress>) {
  progress = { ...progress, ...patch };
  award();
  void save();
  emit();
  queueSync();
}
export function setSettings(s: Partial<Settings>) {
  update({ settings: { ...progress.settings, ...s, t: Date.now() } });
  applyTheme();
}
/** Цвет фона каждой темы: им же красим полосу браузера и системную строку телефона. */
export const PALETTES: { id: Palette; title: string; bg: [string, string] }[] = [
  { id: 'sakura', title: 'Сакура', bg: ['#fff3f7', '#24131c'] },
  { id: 'ai', title: 'Индиго', bg: ['#f3f6fb', '#0d1830'] },
  { id: 'fuji', title: 'Глициния', bg: ['#f7f4fd', '#181329'] },
  { id: 'matcha', title: 'Маття', bg: ['#f3f9ec', '#16200f'] },
  { id: 'momo', title: 'Персик', bg: ['#fff6ef', '#25170f'] },
];
export function applyTheme() {
  const { theme: t, color } = progress.settings;
  const dark = t === 'dark' || (t === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  const pal = PALETTES.find((x) => x.id === color) ?? PALETTES[0];
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.documentElement.dataset.color = pal.id;
  // Отсюда цвет берёт index.html: иначе при каждом запуске мелькала бы чужая тема.
  try { localStorage.look = JSON.stringify([pal.id, t]); } catch { /* хранилище закрыто */ }
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', pal.bg[dark ? 1 : 0]);
}

// ——— дни, очки, серия ———
export const dayKey = (t = Date.now()) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const ZERO: DayStats = { xp: 0, ms: 0, lessons: 0, reviews: 0, speak: 0, perfect: 0, grains: 0, combo: 0, read: 0, verbs: 0, words: 0, kanji: 0 };
/** Всё складывается, кроме цепочки ответов: у неё важна самая длинная. */
const join = (k: keyof DayStats, a: number, b: number) => (k === 'combo' ? Math.max(a, b) : a + b);
export function dayStats(p: Progress, day: string): DayStats {
  const out = { ...ZERO };
  for (const d of Object.values(p.days[day] ?? {})) for (const k of Object.keys(out) as (keyof DayStats)[]) out[k] = join(k, out[k], d[k] || 0);
  return out;
}
export function addDay(add: Partial<DayStats>) {
  const k = dayKey();
  const today = progress.days[k] ?? {};
  const mine = { ...today[device] };
  for (const f of Object.keys(add) as (keyof DayStats)[]) mine[f] = join(f, mine[f] || 0, add[f] || 0);
  update({ days: { ...progress.days, [k]: { ...today, [device]: mine } } });
}
const active = (p: Progress, day: string) => { const s = dayStats(p, day); return s.lessons + s.reviews > 0; };

/**
 * Серия считается заново по истории дней, поэтому совпадает на всех устройствах.
 * Одна «заморозка» есть сразу, ещё по одной за каждые 7 дней занятий, максимум две.
 * Ещё одну можно купить за рыбки: день покупки записан в ledger.
 * Если заморозок нет и пропущен один день, серию возвращают два урока на следующий. Так можно раз в неделю.
 */
export const HEAL_LESSONS = 2;
export function streak(p: Progress, now = Date.now()) {
  const days = Object.keys(p.days).filter((d) => active(p, d)).sort();
  const frozen = new Set<string>();
  let run = 0, best = 0, hold = 1, count = 0, healed = -7;
  let rescue: { run: number; left: number } | null = null; // серия, которую ещё можно вернуть сегодня
  if (!days.length) return { run, best, hold, frozen, today: false, rescue };
  const today = dayKey(now);
  const cur = new Date(`${days[0]}T12:00:00`);
  for (let k = dayKey(+cur); k <= today; cur.setDate(cur.getDate() + 1), k = dayKey(+cur)) {
    if (`ice:${k}` in p.ledger) hold = Math.min(2, hold + 1);
    if (active(p, k)) { run++; count++; if (count % 7 === 0) hold = Math.min(2, hold + 1); }
    else if (k === today) break; // день ещё не кончился
    else if (run > 0 && hold > 0) { hold--; frozen.add(k); }
    else {
      const after = new Date(cur); after.setDate(after.getDate() + 1);
      const next = dayKey(+after), did = dayStats(p, next).lessons;
      if (run > 0 && count - healed >= 7) {
        if (did >= HEAL_LESSONS) { healed = count; frozen.add(k); continue; }
        if (next === today) rescue = { run, left: HEAL_LESSONS - did };
      }
      run = 0;
    }
    best = Math.max(best, run);
  }
  return { run, best, hold, frozen, today: active(p, today), rescue };
}
export const totals = (p: Progress) => Object.keys(p.days).reduce((a, d) => { const s = dayStats(p, d); for (const k of Object.keys(a) as (keyof DayStats)[]) a[k] = join(k, a[k], s[k]); return a; }, { ...ZERO });

// ——— прогресс по курсу ———
export const isDone = (p: Progress, u: Unit, k: LessonKind) => !!p.skipped[u.id] || !!p.lessons[lessonId(u, k)];
export const unitDone = (p: Progress, u: Unit) => !!p.skipped[u.id] || KINDS.every((k) => p.lessons[lessonId(u, k.kind)]);
/**
 * Что дальше. Уроки открыты все, поэтому идём за ученицей: сначала остаток темы, где она занималась последней,
 * потом следующие темы, а пропущенное в начале предлагаем в самом конце.
 */
export function nextLesson(p: Progress, from?: { unit: Unit; kind: LessonKind }): { unit: Unit; kind: LessonKind } | null {
  let at = from ? unitIndex.get(from.unit.id)! : 0, t = 0;
  if (!from) units.forEach((u, i) => { for (const k of KINDS) { const l = p.lessons[lessonId(u, k.kind)]; if (l && l.t >= t) { t = l.t; at = i; } } });
  for (const u of [...units.slice(at), ...units.slice(0, at)]) {
    if (p.skipped[u.id]) continue;
    const k = from?.unit === u ? KINDS.findIndex((x) => x.kind === from.kind) + 1 : 0;
    for (const x of [...KINDS.slice(k), ...KINDS.slice(0, k)]) if (!p.lessons[lessonId(u, x.kind)]) return { unit: u, kind: x.kind };
  }
  return null;
}
export const learnedCount = (p: Progress) => Object.entries(p.cards).filter(([id, c]) => id.startsWith('w:') && isLearned(c)).length;
export const kanjiCount = (p: Progress) => Object.entries(p.cards).filter(([id, c]) => id.startsWith('k:') && isLearned(c)).length;
export const metCount = (p: Progress) => Object.keys(p.cards).filter((id) => id.startsWith('w:')).length;
export const storyRead = (p: Progress, s: Story) => !!p.lessons[storyId(s)];
/** Сколько частей набора пройдено, из трёх. */
export const packDone = (p: Progress, k: Pack) => PARTS.filter((i) => p.lessons[partId(k, i)]).length;
export const nextPart = (p: Progress, k: Pack) => PARTS.find((i) => !p.lessons[partId(k, i)]);
export const reached = (p: Progress, unit: string) => unitDone(p, unitById.get(unit)!);
/** Наборы, которые сейчас по силам: сначала начатые, потом самые ранние. */
export const packsNow = (p: Progress, n: number) => {
  const left = packs.filter((k) => packDone(p, k) < 3), order = new Map(units.map((u, i) => [u.id, i]));
  const open = left.filter((k) => packDone(p, k) > 0 || reached(p, k.after)).sort((a, b) => packDone(p, b) - packDone(p, a) || order.get(a.after)! - order.get(b.after)!);
  return open.slice(0, n);
};
export const talkDone = (p: Progress, t: Talk) => !!p.lessons[t.id];
export const dueCount = (p: Progress) => dueCards(p).length;

// ——— азбуки ———
export const signsMet = (p: Progress, r: KanaRow) => r.signs.filter((s) => p.cards[signCard(s)]).length;
export const rowDone = (p: Progress, r: KanaRow) => !!p.lessons[rowId(r)] || signsMet(p, r) === r.signs.length;
export const kanaDone = (p: Progress, set: 'hira' | 'kata') => course.kana.filter((r) => r.set === set).every((r) => rowDone(p, r));

/** Засчитать темы без прохождения: их слова и знаки проверит повторение в ближайшие две недели. */
export function skipUnits(list: Unit[]) {
  const now = Date.now(), skipped = { ...progress.skipped }, cards = { ...progress.cards };
  let i = 0;
  for (const u of list) if (!unitDone(progress, u)) { skipped[u.id] = now; for (const id of unitCards(u)) cards[id] ??= known(i++, now); }
  update({ skipped, cards });
}

// ——— чтения над иероглифами ———
let segs: { cards: Progress['cards']; set: Set<string> } | null = null;
/** Куски слов, которые уже прочно выучены: 食[た] из 食べる. Над ними чтение больше не нужно. */
export function knownSegs(): Set<string> {
  if (segs?.cards === progress.cards) return segs.set;
  const set = new Set<string>();
  for (const [id, c] of Object.entries(progress.cards)) if (isLearned(c)) for (const r of ruby(wordById.get(id)?.word.ja[0] ?? '')) if (r.r) set.add(`${r.t}[${r.r}]`);
  segs = { cards: progress.cards, set };
  return set;
}

// ——— свои слова ———
export const ownWords = (p: Progress): (Own & { id: string })[] =>
  Object.entries(p.own).filter(([, o]) => !o.del).map(([id, o]) => ({ ...o, id })).sort((a, b) => b.t - a.t);
const plainKey = (m: string) => strip(bare(m));
export const findOwn = (p: Progress, ja: string) => ownWords(p).find((o) => plainKey(o.ja) === plainKey(ja));
export const OWN_LIMIT = { ja: 60, ru: 200 };
/** Слово сразу попадает в повторение: сегодня его ещё помнишь, завтра уже нет. */
export function learnWord(id: string) {
  const now = Date.now();
  if (!progress.cards[id]) update({ cards: { ...progress.cards, [id]: { ...rate(undefined, 1, now), due: startOfDay(now) } } });
}
/** Своё слово. Возвращает false, если такое уже есть. */
export function addOwn(ja: string, ru: string, ctx?: string): boolean {
  ja = ja.trim().replace(/[。、！？…「」]/g, '');
  ru = ru.trim().replace(/\s+/g, ' ').slice(0, OWN_LIMIT.ru);
  if (!plainKey(ja) || ja.length > 160 || !ru || findOwn(progress, ja)) return false;
  const now = Date.now(), id = `m:${now.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  update({
    own: { ...progress.own, [id]: { ja, ru, t: now, ...(ctx ? { ctx } : {}) } },
    cards: { ...progress.cards, [id]: { ...rate(undefined, 1, now), due: startOfDay(now) } },
  });
  return true;
}
export function removeOwn(id: string) {
  const { [id]: _, ...cards } = progress.cards;
  update({ cards, own: { ...progress.own, [id]: { ja: '', ru: '', t: Date.now(), del: true } } });
}

// ——— достижения ———
/** Уроки темы, пройденные без единой ошибки. */
export const goldIn = (p: Progress, u: Unit) => KINDS.filter((k) => p.lessons[lessonId(u, k.kind)]?.best === 100).length;
export const unitGold = (p: Progress, u: Unit) => goldIn(p, u) === KINDS.length;
export const setDone = (p: Progress, id: string) => course.wardrobe.items.every((x) => x.set !== id || `buy:${x.id}` in p.ledger);
const setsDone = (p: Progress) => course.wardrobe.sets.filter((s) => setDone(p, s.id)).length;
export const ACHIEVEMENTS: { id: string; icon: string; title: string; about: string; test: (p: Progress) => boolean }[] = [
  { id: 'first', icon: '🐾', title: '初[はじ]めの一歩[いっぽ]', about: 'Пройти первый урок', test: (p) => Object.keys(p.lessons).length > 0 },
  { id: 's3', icon: '🔥', title: '三日坊主[みっかぼうず]じゃない', about: 'Не бросить на третий день: заниматься 3 дня подряд', test: (p) => streak(p).best >= 3 },
  { id: 's7', icon: '🔥', title: '一週間[いっしゅうかん]', about: 'Заниматься 7 дней подряд', test: (p) => streak(p).best >= 7 },
  { id: 's30', icon: '🌋', title: '一[いっ]か月[げつ]', about: 'Заниматься 30 дней подряд', test: (p) => streak(p).best >= 30 },
  { id: 's100', icon: '🗻', title: '百日[ひゃくにち]', about: 'Заниматься 100 дней подряд', test: (p) => streak(p).best >= 100 },
  { id: 'hira', icon: '🖌️', title: 'ひらがな卒業[そつぎょう]', about: 'Пройти всю хирагану', test: (p) => kanaDone(p, 'hira') },
  { id: 'kata', icon: '✒️', title: 'カタカナ卒業[そつぎょう]', about: 'Пройти всю катакану', test: (p) => kanaDone(p, 'kata') },
  { id: 'w25', icon: '🌱', title: '種[たね]', about: 'Прочно запомнить 25 слов', test: (p) => learnedCount(p) >= 25 },
  { id: 'w100', icon: '🌿', title: '百[ひゃく]の言葉[ことば]', about: 'Прочно запомнить 100 слов', test: (p) => learnedCount(p) >= 100 },
  { id: 'w300', icon: '🌳', title: '桜[さくら]の木[き]', about: 'Прочно запомнить 300 слов', test: (p) => learnedCount(p) >= 300 },
  { id: 'w500', icon: '🌸', title: 'お花見[はなみ]', about: 'Прочно запомнить 500 слов', test: (p) => learnedCount(p) >= 500 },
  { id: 'w1000', icon: '🚢', title: '千[せん]の言葉[ことば]', about: 'Прочно запомнить 1000 слов', test: (p) => learnedCount(p) >= 1000 },
  { id: 'k50', icon: '🀄', title: '漢字[かんじ]五十[ごじゅう]', about: 'Прочно запомнить 50 иероглифов', test: (p) => kanjiCount(p) >= 50 },
  { id: 'k200', icon: '📜', title: '漢字博士[かんじはかせ]', about: 'Прочно запомнить 200 иероглифов', test: (p) => kanjiCount(p) >= 200 },
  { id: 'pack1', icon: '🧺', title: 'いっぱいのかご', about: 'Пройти целиком набор слов', test: (p) => packs.some((k) => packDone(p, k) === 3) },
  { id: 'pack15', icon: '🗃️', title: '十五[じゅうご]の引[ひ]き出[だ]し', about: 'Пройти 15 наборов слов', test: (p) => packs.filter((k) => packDone(p, k) === 3).length >= 15 },
  { id: 'talk5', icon: '🗣️', title: '原稿[げんこう]なし', about: 'Рассказать на время пять разных историй', test: (p) => course.talks.filter((t) => talkDone(p, t)).length >= 5 },
  { id: 'perfect', icon: '💮', title: '満点[まんてん]', about: 'Пройти урок без единой ошибки', test: (p) => totals(p).perfect >= 1 },
  { id: 'perfect10', icon: '👑', title: '満点[まんてん]十回[じゅっかい]', about: 'Десять уроков без ошибок', test: (p) => totals(p).perfect >= 10 },
  { id: 'rev200', icon: '🧠', title: 'いい記憶力[きおくりょく]', about: 'Повторить 200 карточек', test: (p) => totals(p).reviews >= 200 },
  { id: 'combo20', icon: '⚡', title: '止[と]まらない', about: 'Дать 20 верных ответов подряд', test: (p) => totals(p).combo >= 20 },
  { id: 'gold1', icon: '🌟', title: '金[きん]メダル', about: 'Пройти все семь уроков темы без ошибок', test: (p) => units.some((u) => unitGold(p, u)) },
  { id: 'set1', icon: '🧩', title: 'コレクション', about: 'Собрать первый набор вещей', test: (p) => setsDone(p) >= 1 },
  { id: 'setall', icon: '🏛️', title: '博物館[はくぶつかん]', about: 'Собрать все наборы вещей', test: (p) => setsDone(p) === course.wardrobe.sets.length },
  { id: 'speak50', icon: '🎙️', title: '恥[は]ずかしくない', about: 'Произнести вслух 50 фраз', test: (p) => totals(p).speak >= 50 },
  { id: 'read1', icon: '📖', title: '最初[さいしょ]のページ', about: 'Прочитать первую главу или рассказ', test: (p) => course.stories.some((s) => storyRead(p, s)) },
  { id: 'readall', icon: '📚', title: '最後[さいご]まで', about: 'Дочитать историю про Моти до конца', test: (p) => course.stories.filter((s) => !s.packs).every((s) => storyRead(p, s)) },
  { id: 'verbs50', icon: '⚙️', title: '活用名人[かつようめいじん]', about: 'Прочно запомнить 50 форм', test: (p) => Object.entries(p.cards).filter(([id, c]) => id.startsWith('v:') && isLearned(c)).length >= 50 },
  { id: 'hour', icon: '⏳', title: '十時間[じゅうじかん]', about: 'Провести в занятиях 10 часов', test: (p) => totals(p).ms >= 36e6 },
  // Номер с приставкой: s3 уже занят серией в три дня.
  ...course.stages.map((s, i) => ({ id: `stage:${s.id}`, icon: ['☕', '🚄', '🫶', '🏠', '🎓'][i], title: ['観光客[かんこうきゃく]', '旅人[たびびと]', '友[とも]だち', '住民[じゅうみん]', '江戸[えど]っ子[こ]'][i], about: `Закончить этап «${s.title}»`, test: (p: Progress) => s.units.every((u) => unitDone(p, u)) })),
];
function award() {
  const got = ACHIEVEMENTS.filter((a) => !progress.ach[a.id] && a.test(progress));
  if (!got.length) return;
  progress = { ...progress, ach: { ...progress.ach, ...Object.fromEntries(got.map((a) => [a.id, Date.now()])) } };
  fresh.push(...got.map((a) => a.id));
}
export const takeFresh = () => { const f = fresh; fresh = []; return ACHIEVEMENTS.filter((a) => f.includes(a.id)); };

// ——— аккаунт и синхронизация ———
export class ApiError extends Error { constructor(public status: number, msg: string) { super(msg); } }
async function api<T>(path: string, body?: unknown): Promise<T> {
  let r: Response;
  try {
    r = await fetch(`/api/${path}`, { method: body === undefined ? 'GET' : 'POST', headers: body === undefined ? {} : { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body), credentials: 'same-origin' });
  } catch { throw new ApiError(0, 'Нет связи с сервером'); }
  const j = await r.json().catch(() => null);
  if (!r.ok || !j) throw new ApiError(r.status, j?.error ?? 'Сервер не ответил');
  return j as T;
}

let timer = 0;
const queueSync = () => { if (!account) return; clearTimeout(timer); timer = window.setTimeout(() => void syncNow(), 2500); };
let running: Promise<void> | null = null;
export function syncNow(): Promise<void> {
  if (!account) return Promise.resolve();
  running ??= doSync().finally(() => { running = null; });
  return running;
}
async function doSync() {
  const who = account;
  if (sync !== 'busy') { sync = 'busy'; emit(); }
  try {
    const { state } = await api<{ state: Progress }>('sync', { state: progress });
    if (account !== who) return;
    progress = fill(mergeState(progress, state)); // пока ждали ответ, ученица могла продолжить
    applyTheme();
    void save();
    sync = 'ok';
  } catch (e) {
    sync = e instanceof ApiError && e.status === 401 ? 'login' : 'offline';
  }
  emit();
}

export async function signIn(mode: 'login' | 'register', f: { name: string; password: string; invite?: string }, carry: boolean) {
  const { user } = await api<{ user: Account }>(mode, f);
  const guest = progress, wasGuest = !account;
  account = user;
  const local = await get<Progress>(slot());
  progress = fill(wasGuest && carry ? (local ? mergeState(local, guest) : guest) : local);
  if (wasGuest && carry) await del('progress:guest');
  await set('account', account);
  await save();
  await syncNow();
  if (!progress.settings.onboarded) setSettings({ onboarded: true });
  emit();
}
export async function signOut() {
  await syncNow();
  const synced = sync === 'ok', old = slot();
  await api('logout', {}).catch(() => {});
  if (synced) await del(old); // несохранённое на сервере не выбрасываем
  account = null;
  sync = 'off';
  await del('account');
  progress = fill(await get<Progress>(slot()));
  applyTheme();
  emit();
}
export const hasServer = () => api<{ ok: boolean }>('health').then((x) => x.ok, () => false);

export function resetProgress() {
  const e = emptyState();
  update({ ...e, epoch: progress.epoch + 1, settings: { ...progress.settings, t: Date.now() } });
}
export function exportFile() {
  const url = URL.createObjectURL(new Blob([JSON.stringify(progress)], { type: 'application/json' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: `iko-${dayKey()}.json` });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export async function importFile(file: File) {
  let data: unknown;
  try { data = JSON.parse(await file.text()); } catch { throw new Error('Это не файл прогресса'); }
  if (!validState(data)) throw new Error('Это не файл прогресса');
  // После сброса номер эпохи вырос, и старый файл без этой строки молча проиграл бы слияние.
  const epoch = Math.max(progress.epoch, (data as Progress).epoch);
  update(mergeState({ ...progress, epoch }, { ...fill(data as Progress), epoch }));
}
