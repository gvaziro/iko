import { useEffect, useMemo, useState } from 'preact/hooks';
import { fx, play } from '../lib/audio';
import { course, kanjiBy, stageOf, unitById, units } from '../lib/course';
import { kanjiCard, makeProbe, plain, type Probe, rowId, shuffle, signCard } from '../lib/lesson';
import { known, strength } from '../lib/srs';
import { getProgress, kanaDone, rowDone, signsMet, skipUnits, update, useStore } from '../lib/store';
import { kana, kata } from '../../shared/jp.js';
import type { KanaRow, Kanji, Sign, Unit } from '../lib/types';
import { Cat, Icon } from './art';
import { Dialog, plural, Strength } from './common';
import { Choice, Gap, type Result } from './exercises';
import { KanjiCard } from './ink';
import { Ja } from './ja';
import type { Session } from './player';

// ——— азбуки ———
const SETS = [['hira', 'Хирагана', 'Основная азбука: окончания, частицы и всё, что без иероглифов.'], ['kata', 'Катакана', 'Для слов из других языков: меню, вывески, имена. Твоё имя по-японски тоже пишут ею.']] as const;
export function KanaPage({ start, go, onExit }: { start: (s: Session) => void; go: (sub: string) => void; onExit: () => void }) {
  const { p } = useStore();
  const [set, setSet] = useState<'hira' | 'kata'>(kanaDone(p, 'hira') ? 'kata' : 'hira');
  const rows = course.kana.filter((r) => r.set === set), next = rows.find((r) => !rowDone(p, r));
  return <div class="page"><button type="button" class="back" onClick={onExit}><Icon name="back" /> Назад</button>
    <h1>Азбуки</h1>
    <div class="seg" role="tablist">{SETS.map(([id, t]) => <button type="button" key={id} role="tab" aria-selected={set === id} onClick={() => setSet(id)}>{t}</button>)}</div>
    <p class="muted">{SETS.find((x) => x[0] === set)![2]}</p>
    <div class="row wrap">
      {next ? <button type="button" class="btn primary" onClick={() => start({ mode: 'kana', row: next })}>Учить: <span lang="ja">{next.title}</span></button> : <p class="ok-line"><Icon name="check" size={18} /> Все ряды пройдены</p>}
      <button type="button" class="btn ghost" onClick={() => go(`kana:${set}`)}>Быстрая проверка</button></div>
    <p class="small muted">Если большую часть знаков помнишь, начни с проверки: верные сразу засчитаются. Коснись ряда, чтобы пройти его уроком.</p>
    <div class="kana-map">{rows.map((r) => <button type="button" key={r.id} class={`kana-row ${rowDone(p, r) ? 'done' : ''}`} aria-label={`${r.title}, знакомы ${signsMet(p, r)} из ${r.signs.length}`} onClick={() => start({ mode: 'kana', row: r })}>
      {r.signs.map((s) => <span key={s.k} class={`sign s${strength(p.cards[signCard(s)])}`}><b lang="ja">{s.k}</b><small>{s.r}</small></span>)}</button>)}</div>
    <div class="legend small muted" aria-hidden="true"><span class="sign s0" /> новый <span class="sign s1" /> недавно <span class="sign s2" /> держится <span class="sign s4" /> прочно</div>
  </div>;
}

type Task = { s: Sign; options: string[] };
const tasks = (list: Sign[], all: Sign[]): Task[] => list.map((s) => {
  const pool = shuffle(all.filter((x) => x.k.length === s.k.length && x.r !== s.r).map((x) => x.r));
  return { s, options: shuffle([s.r, ...[...new Set(pool)].slice(0, 3)]) };
});
/** Знак и четыре чтения. Верный ответ засчитывает знак, ошибка оставляет его на уроки. */
function SignTest({ list, all, onDone }: { list: Sign[]; all: Sign[]; onDone: (right: Sign[], wrong: Sign[]) => void }) {
  const set = useMemo(() => tasks(list, all), []);
  const [i, setI] = useState(0), [pick, setPick] = useState<string | null>(null), [wrong, setWrong] = useState<Sign[]>([]);
  const t = set[i];
  const choose = (o: string | null) => {
    if (pick !== null) return;
    const ok = o === t.s.r, bad = ok ? wrong : [...wrong, t.s];
    setPick(o ?? ''); setWrong(bad);
    if (getProgress().settings.sounds) (ok ? fx.right : fx.wrong)();
    void play(t.s.k);
    setTimeout(() => { if (i + 1 < set.length) { setPick(null); setI(i + 1); } else onDone(set.map((x) => x.s).filter((s) => !bad.includes(s)), bad); }, ok ? 450 : 1300);
  };
  return <div class="sign-test"><div class="bar"><i style={{ width: `${(i / set.length) * 100}%` }} /></div>
    <p class="kanji-big" lang="ja">{t.s.k}</p>
    <div class="options signs">{t.options.map((o) => <button type="button" key={o} class={`option ${pick !== null && o === t.s.r ? 'right' : ''} ${pick === o && o !== t.s.r ? 'wrong' : ''}`} onClick={() => choose(o)}><span>{o}</span></button>)}</div>
    <button type="button" class="btn ghost wide" onClick={() => choose(null)}>Не помню</button></div>;
}
/** Знаки, названные верно, попадают в повторение сразу прочными. */
function saveSigns(right: Sign[], rows: KanaRow[]) {
  const p = getProgress(), now = Date.now(), cards = { ...p.cards }, lessons = { ...p.lessons };
  right.forEach((s, i) => { cards[signCard(s)] ??= known(i, now); });
  for (const r of rows) if (r.signs.every((s) => cards[signCard(s)])) lessons[rowId(r)] ??= { n: 1, best: 100, t: now };
  update({ cards, lessons });
}
export function KanaCheck({ set, onExit }: { set: 'hira' | 'kata'; onExit: () => void }) {
  const rows = course.kana.filter((r) => r.set === set), all = rows.flatMap((r) => r.signs);
  const [res, setRes] = useState<{ right: Sign[]; wrong: Sign[] } | null>(null);
  const list = useMemo(() => { const p = getProgress(), fresh = all.filter((s) => !p.cards[signCard(s)]); return shuffle(fresh.length ? fresh : all).slice(0, 46); }, []);
  if (res) return <div class="page center"><Cat mood={res.wrong.length < 5 ? 'happy' : 'ok'} /><h1>{res.right.length} из {list.length}</h1>
    <p>{res.wrong.length ? 'Эти знаки ждут тебя в уроках:' : 'Все знаки засчитаны. Теперь они иногда будут приходить в повторение.'}</p>
    {res.wrong.length > 0 && <p class="sign-list" lang="ja">{res.wrong.map((s) => <span key={s.k}>{s.k}<small>{s.r}</small></span>)}</p>}
    <button type="button" class="btn primary" onClick={onExit}>Готово</button></div>;
  return <div class="page"><button type="button" class="back" onClick={onExit}><Icon name="back" /> Назад</button><h1>Как это читается?</h1>
    <SignTest list={list} all={all} onDone={(right, wrong) => { saveSigns(right, rows); setRes({ right, wrong }); }} /></div>;
}

// ——— проверка уровня при знакомстве ———
const PASS = 3; // верных из пяти, чтобы считать тему знакомой
/** Сначала коротко о кане, потом деление пополам: за пять-шесть проб по пять заданий находим тему, с которой начать. */
export function Placement({ onDone }: { onDone: (unit: Unit, kanaWeak: boolean) => void }) {
  const signs = useMemo(() => { const of = (set: string, n: number) => shuffle(course.kana.filter((r) => r.set === set && r.signs[0].k.length === 1).flatMap((r) => r.signs)).slice(0, n); return [...of('hira', 7), ...of('kata', 5)]; }, []);
  const all = useMemo(() => course.kana.flatMap((r) => r.signs), []);
  const [weak, setWeak] = useState<boolean | null>(null);
  // lo: последняя точно знакомая тема, hi: первая точно незнакомая.
  const [range, setRange] = useState({ lo: -1, hi: units.length, at: 7 });
  const [probe, setProbe] = useState<Probe[]>(() => makeProbe(units[7])), [n, setN] = useState(0), [good, setGood] = useState(0), [tried, setTried] = useState(0);
  const [fb, setFb] = useState<Result | null>(null);
  const next = (ok: boolean) => {
    const right = good + (ok ? 1 : 0), bad = n + 1 - right, over = right >= PASS || bad > probe.length - PASS;
    setFb(null); setTried(tried + 1);
    if (!over) { setGood(right); setN(n + 1); return; }
    const lo = right >= PASS ? range.at : range.lo, hi = right >= PASS ? range.hi : range.at;
    if (hi - lo <= 1) return onDone(units[Math.min(units.length - 1, lo + 1)], !!weak);
    // Первые шаги короче половины: новичку незачем попадать в темы этапа N3.
    const at = right >= PASS ? Math.min(lo + 8, Math.ceil((lo + hi) / 2)) : Math.floor((lo + hi) / 2);
    setRange({ lo, hi, at }); setProbe(makeProbe(units[at])); setN(0); setGood(0);
  };
  if (weak === null) return <div class="scroll"><div class="body"><p class="task">Проверка, часть 1 из 2</p><h2>Как это читается?</h2>
    <SignTest list={signs} all={all.filter((s) => s.k.length === 1)} onDone={(right, wrong) => { saveSigns(right, course.kana); setWeak(wrong.length > 2); }} /></div></div>;
  const ex = probe[n], c = { locked: !!fb, submit: (r: Result) => { if (fb) return; setFb(r); setTimeout(() => next(r.ok), r.ok ? 900 : 1600); } };
  return <div class="scroll" key={`${range.at}:${n}`}><div class="body place-head"><p class="task">Проверка, часть 2 из 2</p><div class="bar"><i style={{ width: `${Math.min(96, tried * 4)}%` }} /></div></div>
    {ex.t === 'choice' ? <Choice ex={ex} {...c} /> : <Gap ex={ex} {...c} />}
    <div class="foot"><button type="button" class="btn ghost wide" disabled={!!fb} onClick={() => next(false)}>Не знаю</button></div></div>;
}
/** Всё, что до найденной темы, засчитывается, а слова оттуда приходят в повторение. */
export const startFrom = (u: Unit) => skipUnits(units.slice(0, units.indexOf(u)));
export const placeText = (u: Unit) => { const i = units.indexOf(u); return i === 0 ? 'Начнём с самого начала.' : `${i} ${plural(i, 'тема засчитана', 'темы засчитаны', 'тем засчитано')}. Уровень этапа: ${stageOf(u).level}.`; };

// ——— справочник иероглифов ———
export function KanjiList({ q }: { q: string }) {
  const { p } = useStore();
  const [open, setOpen] = useState<Kanji | null>(null);
  const find = plain(q), fit = (k: Kanji) => !find || [k.k, k.ru, ...k.on, ...k.kun, ...k.words.flatMap((w) => [w.ja, kana(w.ja), w.ru])].some((x) => plain(x).includes(find)) || [...q].some((c) => c === k.k) || k.on.includes(kata(find));
  const groups = units.map((u) => ({ u, list: u.kanji.filter(fit) })).filter((x) => x.list.length);
  useEffect(() => { if (groups.length === 1 && groups[0].list.length === 1 && find) setOpen(groups[0].list[0]); }, [q]);
  return <>
    {!groups.length && <p class="muted">Такого иероглифа в курсе нет.</p>}
    {groups.map(({ u, list }) => <section key={u.id}><h3><Ja m={u.title} /> <small class="muted">{u.ru}</small></h3>
      <div class="kanji-grid">{list.map((k) => <button type="button" key={k.k} onClick={() => setOpen(k)} aria-label={`${k.k}, ${k.ru}`}><b lang="ja">{k.k}</b><small>{k.ru}</small><Strength n={strength(p.cards[kanjiCard(k)])} /></button>)}</div></section>)}
    {open && <Dialog label={`Иероглиф ${open.k}`} onClose={() => setOpen(null)}><KanjiCard k={open} />
      <p class="small muted center-text">Тема «{unitById.get(kanjiBy.get(open.k)!.unit.id)!.ru}»</p>
      <form method="dialog"><button class="btn primary wide">Закрыть</button></form></Dialog>}
  </>;
}
