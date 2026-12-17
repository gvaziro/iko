import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { play } from '../lib/audio';
import type { Exercise, Kanji } from '../lib/types';
import { Icon } from './art';
import { Say } from './common';
import type { ExProps } from './exercises';
import { Ja } from './ja';

// Порядок черт из KanjiVG. Файл отдельный и грузится, только когда нужен.
let data: Promise<Record<string, string[]>> | null = null;
const load = () => (data ??= import('../generated/strokes.json').then((m) => m.default as Record<string, string[]>).catch((e) => { data = null; throw e; }));
function useStrokes(char: string): string[] | null {
  const [s, setS] = useState<string[] | null>(null);
  useEffect(() => { let on = true; load().then((d) => on && setS(d[char] ?? [])).catch(() => on && setS([])); return () => { on = false; }; }, [char]);
  return s;
}

const Grid = () => <path d="M54.5 2v105M2 54.5h105" class="ink-grid" />;
/** Иероглиф, который рисуется сам, черта за чертой. Касание повторяет показ. */
export function Strokes({ char, size = 132 }: { char: string; size?: number }) {
  const s = useStrokes(char), [run, setRun] = useState(0);
  if (!s) return <div style={{ width: size, height: size }} />;
  if (!s.length) return <span class="kanji-big" lang="ja">{char}</span>;
  return <button type="button" class="strokes" aria-label="Показать порядок черт ещё раз" onClick={() => setRun(run + 1)} style={{ width: size, height: size }}>
    <svg viewBox="0 0 109 109" key={run}><Grid />{s.map((d, i) => <path key={`b${i}`} d={d} class="ink-ghost" />)}{s.map((d, i) => <path key={i} d={d} pathLength={1} class="ink-run" style={{ animationDelay: `${0.25 + i * 0.5}s` }} />)}</svg></button>;
}

// ——— сравнение черты с образцом ———
type Pt = [number, number];
const N = 24;
/** Равные по длине шаги вдоль линии: быстро или медленно вели пальцем, неважно. */
function resample(p: Pt[]): Pt[] {
  const len = [0]; for (let i = 1; i < p.length; i++) len.push(len[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]));
  const all = len.at(-1)! || 1, out: Pt[] = [];
  for (let k = 0, i = 1; k < N; k++) {
    const t = (all * k) / (N - 1);
    while (i < p.length - 1 && len[i] < t) i++;
    const a = p[i - 1], b = p[i] ?? a, f = len[i] === len[i - 1] ? 0 : (t - len[i - 1]) / (len[i] - len[i - 1]);
    out.push([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]);
  }
  return out;
}
function points(d: string): Pt[] {
  const el = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  el.setAttribute('d', d);
  const len = el.getTotalLength();
  return Array.from({ length: N }, (_, i) => { const q = el.getPointAtLength((len * i) / (N - 1)); return [q.x, q.y] as Pt; });
}
/** Среднее расхождение двух линий. Общий сдвиг прощаем наполовину: рука редко попадает точно в клетку. */
function gap(a: Pt[], b: Pt[]): number {
  const dx = a.reduce((s, p, i) => s + p[0] - b[i][0], 0) / N / 2, dy = a.reduce((s, p, i) => s + p[1] - b[i][1], 0) / N / 2;
  return a.reduce((s, p, i) => s + Math.hypot(p[0] - dx - b[i][0], p[1] - dy - b[i][1]), 0) / N;
}
const NEAR = 15;

/** Прописи: guided обводит по контуру, иначе знак пишется по памяти, а контур появляется после двух промахов. */
export function Write({ ex, locked, submit }: ExProps<'write'>) {
  const strokes = useStrokes(ex.char), refs = useMemo(() => strokes?.map(points) ?? [], [strokes]);
  const [done, setDone] = useState(0), [line, setLine] = useState<Pt[]>([]), [miss, setMiss] = useState(0), [hint, setHint] = useState(false), [msg, setMsg] = useState('');
  const total = useRef(0), box = useRef<SVGSVGElement>(null), live = useRef<Pt[]>([]);
  useEffect(() => { void play(ex.say); }, []);
  // Знака нет в наборе: писать нечего, идём дальше.
  useEffect(() => { if (strokes && !strokes.length) submit({ ok: true, silent: true }); }, [strokes]);
  const all = strokes?.length ?? 0, over = all > 0 && done >= all;
  const at = (e: PointerEvent): Pt => { const r = box.current!.getBoundingClientRect(); return [((e.clientX - r.left) / r.width) * 109, ((e.clientY - r.top) / r.height) * 109]; };
  const down = (e: PointerEvent) => { if (over || locked || !strokes) return; box.current!.setPointerCapture(e.pointerId); live.current = [at(e)]; setLine(live.current); setMsg(''); };
  const move = (e: PointerEvent) => { if (!live.current.length) return; live.current = [...live.current, at(e)]; setLine(live.current); };
  const up = () => {
    const p = live.current; live.current = []; setLine([]);
    if (p.length < 2 || over) return;
    const mine = resample(p), want = refs[done], long = Math.hypot(want[0][0] - want[N - 1][0], want[0][1] - want[N - 1][1]);
    // Короткая черта наоборот тоже ложится близко, поэтому смотрим, каким концом она подходит лучше.
    const off = gap(mine, want), turned = long > 8 ? gap([...mine].reverse(), want) : Infinity;
    if (off < NEAR && off <= turned) {
      setDone(done + 1); setMiss(0); setHint(false);
      return;
    }
    total.current++;
    const back = turned < NEAR && turned < off, other = refs.findIndex((r, i) => i > done && gap(mine, r) < NEAR * 0.7);
    setMsg(back ? 'Эта черта ведётся в другую сторону.' : other > 0 ? `Сначала черта ${done + 1}, эта идёт позже.` : 'Чуть мимо. Попробуй ещё раз.');
    setMiss(miss + 1);
    if (miss + 1 >= 2) setHint(true);
  };
  useEffect(() => {
    if (!over) return;
    void play(ex.say);
    const ok = total.current <= Math.max(1, Math.floor(all / 4));
    const t = setTimeout(() => submit(ex.guided ? { ok: true, silent: true } : { ok, title: ok ? undefined : 'Этот знак ещё потренируем', answer: ok ? undefined : ex.char, ru: ok ? undefined : ex.ru }), 900);
    return () => clearTimeout(t);
  }, [over]);
  const again = () => { setDone(0); setMiss(0); setHint(false); setMsg(''); };
  const show = ex.guided || hint;
  return <>
    <div class="body center"><p class="task">{ex.guided ? 'Обведи знак' : 'Напиши по памяти'}</p>
      <div class="row"><Say text={ex.say} /><div class="write-what"><b>{ex.ru}</b>{ex.read && <small class="muted" lang="ja">{ex.read}</small>}</div></div>
      <svg viewBox="0 0 109 109" ref={box} class={`ink ${over ? 'over' : ''}`} role="img" aria-label={`Поле для знака, черта ${Math.min(done + 1, all)} из ${all}`} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
        <Grid />
        {ex.guided && strokes?.map((d, i) => <path key={`g${i}`} d={d} class="ink-ghost" />)}
        {strokes?.slice(0, done).map((d, i) => <path key={i} d={d} class="ink-done" />)}
        {show && strokes?.[done] && <><path key={`h${done}${miss}`} d={strokes[done]} pathLength={1} class="ink-hint" /><circle cx={refs[done]?.[0][0]} cy={refs[done]?.[0][1]} r="4.5" class="ink-start" /></>}
        {line.length > 1 && <polyline points={line.map((p) => p.join()).join(' ')} class="ink-line" />}
      </svg>
      <p class="muted small live" aria-live="polite">{msg || (over ? 'Готово!' : all ? `Черта ${done + 1} из ${all}` : ' ')}</p>
      <div class="row"><button type="button" class="btn small ghost" disabled={!done || over} onClick={again}><Icon name="practice" size={18} /> Сначала</button>
        {!ex.guided && <button type="button" class="btn small ghost" disabled={over} onClick={() => { total.current += 2; setHint(true); }}>Подсказка</button>}</div>
    </div>
    <div class="foot"><button type="button" class="btn ghost wide" disabled={over || locked} onClick={() => submit({ ok: true, silent: true })}>Пропустить</button></div>
  </>;
}

/** Знакомство с иероглифом: смысл, подсказка, чтения и слова, в которых он живёт. */
export function KanjiCard({ k }: { k: Kanji }) {
  return <div class="kanji-card">
    <Strokes char={k.k} />
    <p class="ru-big">{k.ru}</p>
    <p class="note">{k.hint}</p>
    <dl class="reads">{k.on.length > 0 && <div><dt>В составе слов</dt><dd lang="ja">{k.on.join('、')}</dd></div>}{k.kun.length > 0 && <div><dt>Само по себе</dt><dd lang="ja">{k.kun.map((r, i) => <span key={r}>{i > 0 && '、'}{r.replace(/\(.*/, '')}{r.includes('(') && <i>{r.match(/\((.*)\)/)![1]}</i>}</span>)}</dd></div>}</dl>
    <ul class="kanji-words">{k.words.map((w) => <li key={w.ja}><Say text={w.ja} /><span><b><Ja m={w.ja} all /></b><small class="muted">{w.ru}</small></span></li>)}</ul>
  </div>;
}
export function KanjiIntro({ ex, submit }: ExProps<'kanji'>) {
  useEffect(() => { void play(ex.kanji.words[0].ja); }, []);
  return <><div class="body center"><p class="task">Новый иероглиф</p><KanjiCard k={ex.kanji} /></div>
    <div class="foot"><button type="button" class="btn primary wide" data-enter onClick={() => submit({ ok: true, silent: true })}>Дальше</button></div></>;
}
export function SignIntro({ ex, submit }: ExProps<'sign'>) {
  const s = ex.sign;
  useEffect(() => { void play(s.k); }, []);
  return <><div class="body center"><p class="task">Новый знак</p>
    <div class="word-card">{s.k.length === 1 ? <Strokes char={s.k} size={150} /> : <span class="kanji-big" lang="ja">{s.k}</span>}
      <p class="ru-big">{s.r}</p>{s.hint && <p class="note">{s.hint}</p>}<Say text={s.k} /></div></div>
    <div class="foot"><button type="button" class="btn primary wide" data-enter onClick={() => submit({ ok: true, silent: true })}>Дальше</button></div></>;
}
export type InkEx = Extract<Exercise, { t: 'write' | 'kanji' | 'sign' }>;
