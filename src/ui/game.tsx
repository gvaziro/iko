import type { ComponentChildren } from 'preact';
import { useEffect, useMemo, useState } from 'preact/hooks';
import { fx, play } from '../lib/audio';
import { course } from '../lib/course';
import { activeDays, BOX, boxes, buy, buyIce, canIce, deal, DEALS, grains, ICE_COST, itemById, ITEMS, km, makeDeal, mixUp, month, MONTHS, openBox, outfit, owned, ownedCount, pieces, QUEST_GIFT, quests, RARITY, SETS, SEVEN, SLOTS, STAKE, stopsAt, trip, wear, week, WEEK, type Box, type Kind, type Loot } from '../lib/game';
import { ACHIEVEMENTS, addOwn, dayKey, findOwn, getProgress, setSettings, streak, useStore } from '../lib/store';
import type { Item, Progress, Slot, Stop } from '../lib/types';
import { Cat, Chest, Fish, Flame, Icon } from './art';
import { bare } from '../lib/text';
import { days, Dialog, plural, Say, toast } from './common';
import { Ja } from './ja';
import { Scene } from './scenes';

export const grainsN = (n: number) => `${n} ${plural(n, 'рыбка', 'рыбки', 'рыбок')}`;

/** Моти в том, что на ней сейчас надето. */
export function Moti({ mood, size }: { mood?: 'ok' | 'happy' | 'sad'; size?: number }) {
  const { p } = useStore();
  return <Cat mood={mood} size={size} wear={outfit(p)} />;
}

export const Bar = ({ value, label }: { value: number; label?: string }) => <div class="bar" role="img" aria-label={label}><i style={{ width: `${Math.max(0, Math.min(1, value)) * 100}%` }} /></div>;

// ——— задания дня ———
export function QuestRow({ q }: { q: ReturnType<typeof quests>[number] }) {
  return <div class={`quest ${q.done ? 'done' : ''}`}><span class="quest-icon"><Icon name={q.done ? 'check' : q.icon} size={20} /></span>
    <span class="quest-text"><b>{q.title}</b><Bar value={q.have / q.goal} label={`${q.have} из ${q.goal}`} /></span>
    <span class="quest-end">{q.done ? <span class="gain">+{QUEST_GIFT}<Fish size={16} /></span> : `${q.have}/${q.goal}`}</span></div>;
}
// ——— дорога домой ———
export function TripStrip({ onOpen }: { onOpen: () => void }) {
  const { p } = useStore();
  const t = trip(km(p));
  return <button type="button" class="trip-strip" onClick={onOpen}>
    <span class="thumb"><Scene name={(t.next ?? t.at).scene} /></span>
    <span class="quest-text"><b>{t.next ? `${t.next.ru}: ещё ${t.left} км` : 'Вся дорога пройдена!'}</b><Bar value={t.part} label={`Пройдено ${Math.round(t.part * 100)}%`} /></span>
    <Icon name="back" size={18} /></button>;
}

export function Postcard({ stop }: { stop: Stop }) {
  return <article class="postcard"><Scene name={stop.scene} />
    <div class="postcard-in"><div class="row between"><h3><Ja m={stop.name} all /> <small class="muted">{stop.ru}</small></h3><Say text={stop.name} /></div>
      <div class="row quote"><Say text={stop.ja} /><span><Ja m={stop.ja} /><br /><small class="muted">{stop.tr}</small></span></div>
      <p class="small">{stop.fact}</p></div></article>;
}

export function TripPage({ onExit }: { onExit: () => void }) {
  const { p } = useStore();
  const [open, setOpen] = useState<Stop | null>(null);
  const n = km(p), t = trip(n), got = stopsAt(n).length;
  return <div class="page"><button type="button" class="back" onClick={onExit}><Icon name="back" /> Назад</button>
    <h1>Дорога домой</h1>
    <p class="muted">Моти возвращается с Окинавы домой, на Хоккайдо, а ты ведёшь её занятиями. Каждый урок прибавляет километры, в каждом новом месте ждёт открытка и 10 рыбок.</p>
    <section class="block"><div class="row between wide"><b>Пройдено {n} км</b><span class="muted">{got} из {course.trip.length}</span></div><Bar value={t.part} />
      {t.next && <p class="small muted">Следующая остановка: {t.next.ru}, ещё {t.left} км.</p>}</section>
    <div class="album">{course.trip.map((s) => {
      const here = s.km <= n;
      return <button type="button" key={s.id} class={here ? '' : 'far'} onClick={() => (here ? setOpen(s) : toast(`${s.ru}: ещё ${s.km - n} км`))}>
        <Scene name={s.scene} /><b><Ja m={s.name} /></b><small>{here ? s.ru : `ещё ${s.km - n} км`}</small></button>;
    })}</div>
    {open && <Dialog label={open.ru} onClose={() => setOpen(null)}><Postcard stop={open} /><form method="dialog"><button class="btn primary wide">Закрыть</button></form></Dialog>}
  </div>;
}

// ——— цели: неделя, месяц, дорога ———
/** Три цели в одной полосе, её листают пальцем. */
export function Goals({ go }: { go: (tab: string, sub?: string) => void }) {
  const { p } = useStore();
  const w = week(p), m = month(p);
  return <div class="goals" role="group" aria-label="Цели">
    <button type="button" class="goal" onClick={() => go('me', 'sets')}><b>Неделя: {w.have} км</b>
      <span class="track"><Bar value={w.part} label={`${w.have} км за неделю`} />{WEEK.map((x, i) => <span key={x.km} class={w.have >= x.km ? 'got' : ''} style={{ left: `${((i + 1) / WEEK.length) * 100}%` }}><Chest kind={x.kind} size={30} /></span>)}</span>
      <small class="muted">{w.next ? `До сундука ещё ${w.left} км` : 'Все сундуки недели твои'}</small></button>
    <button type="button" class="goal side" onClick={() => go('me', `wardrobe:${m.item.id}`)}><span class={m.done ? '' : 'shade'}><Cat size={64} wear={[m.item.id]} /></span>
      <span class="quest-text"><b>Вещь месяца: <Ja m={m.item.ja} all /></b><Bar value={m.have / m.goal} label={`${m.have} из ${m.goal}`} /><small class="muted">{m.done ? 'Уже твоя!' : `Заданий дня: ${m.have} из ${m.goal}, осталось ${days(m.left)}`}</small></span></button>
    <TripStrip onOpen={() => go('me', 'trip')} />
  </div>;
}

// ——— сундуки ———
const boxesN = (n: number) => `${n} ${plural(n, 'сундук', 'сундука', 'сундуков')}`;
export function BoxCall({ onOpen }: { onOpen: () => void }) {
  const { p } = useStore();
  const list = boxes(p);
  if (!list.length) return null;
  const best = list.at(-1)!;
  return <button type="button" class="box-call" onClick={onOpen}><Chest kind={best.kind} size={54} /><span class="quest-text"><b>{list.length === 1 ? 'Тебя ждёт сундук' : `Тебя ${plural(list.length, 'ждёт', 'ждут', 'ждут')} ${boxesN(list.length)}`}</b><small>{best.why}</small></span><span class="btn primary small" aria-hidden="true">Открыть</span></button>;
}

/** Открываем сундуки по одному. Награда записывается сразу при касании, анимация только показывает её. */
export function BoxDialog({ onClose }: { onClose: () => void }) {
  const { p } = useStore();
  const [box, setBox] = useState<Box | undefined>(() => boxes(p)[0]);
  const [got, setGot] = useState<Loot | null>(null);
  const [step, setStep] = useState<'shut' | 'shake' | 'open'>('shut');
  const rest = boxes(p).filter((b) => b.key !== box?.key);
  const x = got?.item, set = x && SETS.find((s) => s.id === x.set), have = set ? pieces(set.id).filter((i) => owned(p, i.id)).length : 0;
  const prize = set && have === 3 ? ITEMS.find((i) => i.prize === set.id) : undefined;
  const snd = p.settings.sounds;
  const tap = () => {
    if (!box || step !== 'shut') return;
    const loot = openBox(box);
    if (!loot) return onClose();
    setGot(loot); setStep('shake');
    if (snd) fx.rattle();
    navigator.vibrate?.([40, 60, 40, 60, 80]);
  };
  useEffect(() => {
    if (step !== 'shake' || !got) return;
    const t = setTimeout(() => { setStep('open'); if (snd) fx.open(got.item?.rarity); if (got.item) setTimeout(() => void play(got.item!.ja), snd ? 750 : 250); }, matchMedia('(prefers-reduced-motion: reduce)').matches ? 50 : 750);
    return () => clearTimeout(t);
  }, [step]);
  const next = () => { setBox(rest[0]); setGot(null); setStep('shut'); };
  if (!box) return null;
  const on = outfit(p), wearing = x ? [...on.filter((id) => itemById.get(id)!.slot !== x.slot), x.id] : on;
  return <Dialog label="Сундук" onClose={onClose}>
    <div class={`unbox ${step} r${x?.rarity ?? 0}`}>
      {step !== 'open' ? <><h2>{BOX[box.kind].ru}</h2><p class="muted">{box.why}</p>
        <button type="button" class="box-tap" onClick={tap} aria-label="Открыть сундук"><Chest kind={box.kind} size={170} /></button>
        <p class="small muted">{step === 'shut' ? 'Коснись сундука' : 'Что же там…'}</p></>
        : <><Confetti n={x ? 18 + x.rarity * 8 : 14} /><span class="rays" aria-hidden="true" />
          {x ? <><span class="rarity">{RARITY[x.rarity]} вещь</span><Cat size={180} mood="happy" wear={wearing} />
            <div class="row"><Say text={x.ja} /><h2><Ja m={x.ja} all /></h2></div><p class="muted">{x.ru}{got!.grains > 0 && `, и ещё ${grainsN(got!.grains)}`}</p>
            {set && <p class="note">{prize ? <>Набор «{set.ru}» собран! Новый окрас: <b><Ja m={prize.ja} all /></b></> : <>Набор «{set.ru}»: {have} из 3</>}</p>}</>
            : <><Chest kind={box.kind} size={130} open /><h2 class="row">+<Count to={got!.grains} /> <Fish size={30} /></h2><p class="muted">{grainsN(got!.grains)} в запас</p></>}</>}
    </div>
    {step === 'open' && <div class="col wide">
      {x && !on.includes(x.id) && <button type="button" class="btn primary wide" onClick={() => { if (prize) wear(prize); wear(x); if (rest.length) next(); else onClose(); }}>{prize ? 'Надеть вместе с окрасом' : 'Надеть'}</button>}
      {x && !findOwn(p, x.ja) && <button type="button" class="btn ghost wide" onClick={() => { if (addOwn(x.ja, x.ru)) toast(`«${bare(x.ja)}» теперь в «Моих словах»`); }}>Учить это слово</button>}
      {rest.length > 0 ? <button type="button" class={`btn wide ${x ? 'ghost' : 'primary'}`} onClick={next}>Следующий сундук, осталось {rest.length}</button> : <button type="button" class={`btn wide ${x ? 'ghost' : 'primary'}`} onClick={onClose}>Забрать</button>}</div>}
  </Dialog>;
}

// ——— Моти отвечает на касание ———
let said = -1;
export function TalkingCat({ size, mood, shown }: { size: number; mood?: 'ok' | 'happy' | 'sad'; shown?: string[] }) {
  const { p } = useStore();
  const [say, setSay] = useState<{ ja: string; ru: string; n: number } | null>(null);
  useEffect(() => { if (!say) return; const t = setTimeout(() => setSay(null), 4500); return () => clearTimeout(t); }, [say]);
  const tap = () => {
    const all = course.wardrobe.says;
    said = (said + 1 + Math.floor(Math.random() * (all.length - 1))) % all.length;
    setSay({ ...all[said], n: Date.now() });
    if (p.settings.sounds) fx.meow();
    setTimeout(() => void play(all[said].ja), p.settings.sounds ? 600 : 0);
  };
  return <button type="button" class="talking" aria-label="Моти: послушать, что она скажет" onClick={tap}>
    {say && <span class="bubble" key={say.n} role="status"><b><Ja m={say.ja} /></b><small>{say.ru}</small></span>}
    <span class={say ? 'jump' : ''} key={`j${say?.n ?? 0}`}><Cat size={size} mood={say ? 'happy' : mood} wear={shown ?? outfit(p)} /></span></button>;
}

// ——— гардероб ———
/** За некоторые награды Моти получает вещь, которую больше нигде не взять. */
export const gift = (id: string) => { const x = ITEMS.find((i) => i.ach === id); return x ? `. Подарок: ${x.ru}` : ''; };
/** Как получить вещь, которая не продаётся. */
export function howTo(x: Item): string {
  if (x.prize) return `За набор «${SETS.find((s) => s.id === x.prize)!.ru}»`;
  if (x.month) return `${MONTHS[x.month - 1][0].toUpperCase()}${MONTHS[x.month - 1].slice(1)}: 20 заданий дня за месяц`;
  return ACHIEVEMENTS.find((a) => a.id === x.ach)?.about ?? '';
}
export function Wardrobe({ onExit, go, first }: { onExit: () => void; go: (tab: string, sub?: string) => void; first?: string }) {
  const { p } = useStore();
  const start = itemById.get(first ?? '');
  const [slot, setSlot] = useState<Slot>(start?.slot ?? 'skin');
  const [tryOn, setTryOn] = useState<Item | null>(start && !owned(p, start.id) ? start : null);
  const have = grains(p), on = outfit(p), want = p.settings.wish;
  const shown = tryOn ? [...on.filter((id) => itemById.get(id)!.slot !== tryOn.slot), tryOn.id] : on;
  const tap = (x: Item) => { if (owned(p, x.id)) { setTryOn(null); wear(x); } else setTryOn(tryOn === x ? null : x); };
  const take = () => { if (tryOn && buy(tryOn)) { if (p.settings.sounds) fx.coin(); void play(tryOn.ja); toast(`Теперь это твоё: ${bare(tryOn.ja)}`); setTryOn(null); } };
  const list = ITEMS.filter((x) => x.slot === slot).sort((a, b) => Number(!a.cost) - Number(!b.cost) || a.cost - b.cost || a.rarity - b.rarity);
  return <div class="page wardrobe"><button type="button" class="back" onClick={onExit}><Icon name="back" /> Назад</button>
    <div class="row between"><h1>Гардероб</h1><span class="purse"><Fish /> {have}</span></div>
    <div class="mirror"><TalkingCat size={170} mood={tryOn ? 'happy' : 'ok'} shown={shown} />
      {tryOn && <div class="col wide"><div class="row try"><Say text={tryOn.ja} /><span><b><Ja m={tryOn.ja} all /></b><br /><span class="muted">{tryOn.ru}, {RARITY[tryOn.rarity]}</span></span></div>
        {!tryOn.cost ? <p class="center-text small">{howTo(tryOn)}</p>
          : have >= tryOn.cost ? <button type="button" class="btn primary wide" onClick={take}>Купить за {tryOn.cost} <Fish size={18} /></button>
            : <button type="button" class="btn onhero wide" aria-pressed={want === tryOn.id} onClick={() => setSettings({ wish: want === tryOn.id ? undefined : tryOn.id })}>{want === tryOn.id ? `Копим: ещё ${grainsN(tryOn.cost - have)}` : `Копить на неё, ещё ${grainsN(tryOn.cost - have)}`}</button>}</div>}</div>
    <div class="row between"><button type="button" class="btn small" onClick={() => go('me', 'sets')}><Icon name="puzzle" size={20} /> Наборы</button>
      <span class="muted small nowrap">{ownedCount(p)} из {ITEMS.length}</span>
      <button type="button" class="btn small" onClick={() => { setTryOn(null); mixUp(); }}><Icon name="shuffle" size={20} /> Наугад</button></div>
    <div class="slots" role="tablist" aria-label="Что надеть">{SLOTS.map(([id, title]) => <button type="button" key={id} role="tab" aria-selected={slot === id} onClick={() => setSlot(id)}>{title}</button>)}</div>
    <div class="shelf">{list.map((x) => {
      const mine = owned(p, x.id), worn = on.includes(x.id);
      return <button type="button" key={x.id} class={`r${x.rarity} ${worn ? 'worn' : ''} ${tryOn === x ? 'trying' : ''} ${mine ? 'mine' : ''}`} aria-pressed={worn} onClick={() => tap(x)}>
        <Cat size={84} wear={[x.id]} /><b><Ja m={x.ja} all /></b><small>{x.ru}</small><span class="price">{worn ? 'Надето' : mine ? 'Надеть' : x.cost ? <>{x.cost} <Fish size={15} /></> : <Icon name={x.month ? 'gift' : x.prize ? 'puzzle' : 'trophy'} size={18} />}</span></button>;
    })}</div>
    <p class="muted small">Рыбок дают за уроки, задания дня, награды и остановки в пути. Вещи ещё лежат в сундуках.</p>
  </div>;
}

// ——— наборы и сундуки ———
const Thumb = ({ x, p, go }: { x: Item; p: Progress; go: (tab: string, sub?: string) => void }) => <button type="button" class={`thumb-item ${owned(p, x.id) ? '' : 'shade'}`} aria-label={`${x.ru}${owned(p, x.id) ? '' : ', пока нет'}`} onClick={() => go('me', `wardrobe:${x.id}`)}><Cat size={66} wear={[x.id]} />{owned(p, x.id) && <span class="got-it"><Icon name="check" size={14} /></span>}</button>;
export function SetsPage({ onExit, go }: { onExit: () => void; go: (tab: string, sub?: string) => void }) {
  const { p } = useStore();
  const [open, setOpen] = useState(false);
  const now = month(p).item, w = week(p), far = SEVEN - (activeDays(p) % SEVEN);
  const ready = SETS.map((s) => ({ s, list: pieces(s.id), prize: ITEMS.find((x) => x.prize === s.id)! })).map((x) => ({ ...x, n: x.list.filter((i) => owned(p, i.id)).length })).sort((a, b) => (b.n % 3) - (a.n % 3));
  return <div class="page"><button type="button" class="back" onClick={onExit}><Icon name="back" /> Назад</button>
    <div class="row between"><h1>Сундуки и наборы</h1><span class="muted nowrap">{ownedCount(p)} из {ITEMS.length}</span></div>
    <BoxCall onOpen={() => setOpen(true)} />
    <section class="block wide"><h2>За что дают сундуки</h2>
      <ul class="ways"><li><Chest kind="wood" size={38} /><span>Все три задания дня</span></li><li><Chest kind="red" size={38} /><span>Каждые {SEVEN} дней занятий, можно не подряд. Ещё {days(far)}</span></li><li><Chest kind="red" size={38} /><span>Тема, где все семь уроков без ошибок</span></li>
        <li><Chest kind={w.next?.kind ?? 'gold'} size={38} /><span>{WEEK.map((x) => x.km).join(', ')} км за неделю. Сейчас {w.have}</span></li><li><Chest kind="gold" size={38} /><span>Этап курса целиком. Ещё сундуки лежат на остановках в пути</span></li></ul></section>
    <h2>Наборы</h2>
    <p class="muted small">Собери три вещи, и Моти получит окрас, который больше нигде не взять.</p>
    {ready.map(({ s, list, prize, n }) => <section key={s.id} class={`block set ${n === 3 ? 'full' : ''}`}><div class="row between wide"><span class="row"><Say text={s.ja} /><span><b>{s.ru}</b><br /><small class="muted"><Ja m={s.ja} all /></small></span></span><span class="muted nowrap">{n} из 3</span></div>
      <div class="set-row">{list.map((x) => <Thumb key={x.id} x={x} p={p} go={go} />)}<Icon name="back" size={18} /><Thumb x={prize} p={p} go={go} /></div></section>)}
    <h2>Вещи месяцев</h2>
    <p class="muted small">За 20 заданий дня в своём месяце. Не получилось, вещь вернётся через год.</p>
    <div class="shelf">{ITEMS.filter((x) => x.month).sort((a, b) => ((a.month! - now.month! + 12) % 12) - ((b.month! - now.month! + 12) % 12)).map((x) => <button type="button" key={x.id} class={`${owned(p, x.id) ? 'mine' : 'shade'} ${x === now ? 'trying' : ''}`} onClick={() => go('me', `wardrobe:${x.id}`)}><Cat size={78} wear={[x.id]} /><b>{MONTHS[x.month! - 1]}</b><small>{x.ru}</small></button>)}</div>
    <h2>За награды</h2>
    <div class="shelf">{ITEMS.filter((x) => x.ach).map((x) => <button type="button" key={x.id} class={owned(p, x.id) ? 'mine' : 'shade'} onClick={() => go('me', `wardrobe:${x.id}`)}><Cat size={78} wear={[x.id]} /><b>{x.ru}</b><small>{howTo(x)}</small></button>)}</div>
    <section class="block wide"><h2>Что внутри</h2>{(Object.keys(BOX) as Kind[]).map((k) => <div class="row odds" key={k}><Chest kind={k} size={44} /><span><b>{BOX[k].ru}</b><br /><small>{BOX[k].about}</small><br /><small class="muted">{BOX[k].odds.flatMap((n, i) => (n ? `${RARITY[i + 1]} ${n}%` : [])).join(', ')}</small></span></div>)}
      <p class="small muted">Повторов не бывает. Сундук нельзя купить, только заработать занятиями, а любую вещь из него можно просто взять в гардеробе за рыбок.</p></section>
    {open && <BoxDialog onClose={() => setOpen(false)} />}
  </div>;
}

// ——— серия ———
export function Week({ pop }: { pop?: boolean }) {
  const { p } = useStore();
  const s = streak(p), now = new Date(); now.setHours(12, 0, 0, 0);
  const start = new Date(now); start.setDate(now.getDate() - ((now.getDay() + 6) % 7));
  return <ol class="week">{['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'].map((name, i) => {
    const d = new Date(start); d.setDate(start.getDate() + i);
    const k = dayKey(+d), today = k === dayKey(), done = Object.values(p.days[k] ?? {}).some((x) => (x.lessons || 0) + (x.reviews || 0) > 0);
    return <li key={name} class={`${done ? 'on' : s.frozen.has(k) ? 'ice' : ''} ${today ? 'now' : ''} ${pop && today ? 'pop' : ''}`}><i>{done && <Icon name="check" size={16} />}</i><small>{name}</small></li>;
  })}</ol>;
}
export function StreakDialog({ onClose }: { onClose: () => void }) {
  const { p } = useStore();
  const s = streak(p), b = deal(p), have = grains(p);
  return <Dialog label="Серия" onClose={onClose}>
    <div class="row"><Flame on={s.today} /><h2>{s.rescue ? `Серию ${days(s.rescue.run)} можно вернуть` : s.run > 0 ? `Серия: ${days(s.run)}` : 'Серия начнётся с первого урока'}</h2></div>
    <Week />
    {s.rescue && <p class="note">{s.rescue.left === 2 ? 'Два урока' : 'Ещё один урок'} сегодня, и она продолжится.</p>}
    <p class="small muted">Хватит одного урока или повторения в день. Если день пропущен, выручит заморозка: в запасе {s.hold}. Новая даётся за каждые 7 дней занятий.</p>
    {s.hold < 2 && Object.keys(p.days).length > 0 && <button type="button" class="btn small" disabled={!canIce(p)} onClick={() => { if (buyIce()) { if (p.settings.sounds) fx.coin(); toast('Заморозка в запасе'); } }}><Icon name="snow" size={20} /> Заморозка за {ICE_COST} <Fish size={16} /></button>}
    {s.hold < 2 && Object.keys(p.days).length > 0 && <button type="button" class="btn small" disabled={!canIce(p)} onClick={() => { if (buyIce()) { if (p.settings.sounds) fx.coin(); toast('Заморозка в запасе'); } }}><Icon name="snow" size={20} /> Заморозка за {ICE_COST} <Fish size={16} /></button>}
    {b ? <div class="deal"><b>Уговор: {days(b.n)} без пропуска</b><Bar value={b.done / b.n} label={`${b.done} из ${b.n}`} /><small class="muted">Пройдено {b.done} из {b.n}. В конце вернётся {grainsN(b.back)}.</small></div>
      : <><h3>Уговор с Моти</h3><p class="small muted">Поставь {grainsN(STAKE)} на то, что не пропустишь ни дня. Получится, вернётся больше.</p>
        <div class="deals">{DEALS.map((d) => <button type="button" key={d.n} disabled={have < STAKE} onClick={() => { if (makeDeal(d.n)) { fx.coin(); toast('Уговор заключён'); } }}><b>{days(d.n)}</b><small>+{d.back} <Fish size={14} /></small></button>)}</div>
        {have < STAKE && <p class="small muted">Пока в запасе {grainsN(have)}.</p>}</>}
    <form method="dialog"><button class="btn primary wide">Понятно</button></form>
  </Dialog>;
}

// ——— праздник ———
export function Confetti({ n = 36 }: { n?: number }) {
  const bits = useMemo(() => Array.from({ length: n }, (_, i) => ({ left: Math.random() * 100, delay: Math.random() * 0.5, time: 1.8 + Math.random() * 1.4, turn: Math.random() * 720 - 360, drift: Math.random() * 120 - 60, c: i % 4 })), []);
  return <div class="confetti" aria-hidden="true">{bits.map((b, i) => <i key={i} class={`c${b.c}`} style={{ left: `${b.left}%`, animationDelay: `${b.delay}s`, animationDuration: `${b.time}s`, '--turn': `${b.turn}deg`, '--drift': `${b.drift}px` } as any} />)}</div>;
}
/** Число, которое набегает от нуля. */
export function Count({ to, from = 0, children }: { to: number; from?: number; children?: ComponentChildren }) {
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const [v, setV] = useState(still ? to : from);
  useEffect(() => {
    if (still || to === from) return setV(to);
    const t0 = performance.now(); let id = 0;
    const step = (t: number) => { const k = Math.min(1, (t - t0) / 700); setV(Math.round(from + (to - from) * (1 - (1 - k) ** 3))); if (k < 1) id = requestAnimationFrame(step); };
    id = requestAnimationFrame(step);
    const end = setTimeout(() => setV(to), 900); // в фоновой вкладке кадров нет
    return () => { cancelAnimationFrame(id); clearTimeout(end); };
  }, [to]);
  return <>{v}{children}</>;
}
export const newStops = (before: number) => stopsAt(km(getProgress())).filter((s) => s.km > before);
