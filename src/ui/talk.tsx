import { useEffect, useRef, useState } from 'preact/hooks';
import { fx, stopAudio } from '../lib/audio';
import { course, unitById } from '../lib/course';
import { canRecord, record } from '../lib/speech';
import { getProgress, reached, talkDone, useStore } from '../lib/store';
import type { Talk } from '../lib/types';
import { Icon, Ring } from './art';
import { Say } from './common';
import { Ja } from './ja';
import type { ExProps } from './exercises';
import type { Session } from './player';

export const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
export const span = (s: number) => (s % 60 === 0 ? `${s / 60} мин` : s > 60 ? `${Math.floor(s / 60)} мин ${s % 60} с` : `${s} с`);

export function Talks({ start, onExit }: { start: (s: Session) => void; onExit: () => void }) {
  const { p } = useStore();
  return <div class="page"><button type="button" class="back" onClick={onExit}><Icon name="back" /> Назад</button>
    <h1>Рассказ на время</h1>
    <p class="muted">Рассказываешь одно и то же три раза, и каждый раз времени меньше. Речь становится быстрее, потому что слова уже подобраны. Проверять никто не будет: запись остаётся у тебя и пропадает после выхода.</p>
    <div class="list">{course.talks.map((t) => <button type="button" key={t.id} class="story-row" onClick={() => start({ mode: 'talk', talk: t })}>
      <span class="unit-icon" aria-hidden="true">{t.icon}</span>
      <span class="unit-name"><b>{t.ru}</b><span>{t.secs.map(span).join(', ')}{reached(p, t.after) ? '' : `. Легче после темы «${unitById.get(t.after)!.ru}»`}</span></span>
      {talkDone(p, t) ? <span class="badge" aria-label="Пройдено"><Icon name="check" size={16} /></span> : <Icon name="mic" size={18} />}</button>)}</div>
  </div>;
}

const List = ({ items, ru = true }: { items: Talk['points']; ru?: boolean }) => <ul class="words talk-list">{items.map((x) => <li key={x.ja}><Say text={x.ja} /><span class="w"><b><Ja m={x.ja} /></b>{ru && <span>{x.ru}</span>}</span></li>)}</ul>;

/** План, три круга с обратным отсчётом и сравнение записей. */
export function TalkView({ ex, submit }: ExProps<'talk'>) {
  const t = ex.talk;
  const [stage, setStage] = useState<'plan' | 'talk' | 'rest'>('plan');
  const [round, setRound] = useState(0);
  const [left, setLeft] = useState(t.secs[0]);
  const [tapes, setTapes] = useState<(string | null)[]>([]);
  const [rec, setRec] = useState(canRecord());
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const stop = useRef<(() => Promise<string>) | null>(null), lock = useRef<{ release(): Promise<void> } | null>(null);
  const alive = useRef(true), until = useRef(0), urls = useRef<string[]>([]);

  useEffect(() => () => {
    alive.current = false;
    void stop.current?.().then(URL.revokeObjectURL);
    void lock.current?.release().catch(() => {});
    urls.current.forEach((u) => URL.revokeObjectURL(u));
  }, []);

  const begin = async (n: number) => {
    if (busy) return;
    setBusy(true);
    setRound(n);
    stopAudio();
    setMsg('');
    if (rec) {
      try {
        const r = await record();
        if (!alive.current) return void r.stop().then(URL.revokeObjectURL);
        stop.current = r.stop;
      } catch { setRec(false); setMsg('Нет доступа к микрофону. Говори без записи, польза та же.'); }
    }
    // Руки свободны, поэтому экран не должен гаснуть посреди рассказа.
    try { lock.current = await (navigator as any).wakeLock?.request('screen'); } catch { /* не везде есть */ }
    if (!alive.current) return;
    until.current = Date.now() + t.secs[n] * 1000;
    setLeft(t.secs[n]);
    setStage('talk');
    setBusy(false);
  };
  const done = async () => {
    setStage('rest');
    void lock.current?.release().catch(() => {});
    const tape = stop.current ? await stop.current() : null;
    stop.current = null;
    if (!alive.current) return void (tape && URL.revokeObjectURL(tape));
    if (tape) urls.current.push(tape);
    setTapes((x) => [...x, tape]);
  };
  useEffect(() => {
    if (stage !== 'talk') return;
    const timer = setInterval(() => {
      const s = Math.max(0, Math.ceil((until.current - Date.now()) / 1000));
      setLeft(s);
      if (!s) { clearInterval(timer); if (getProgress().settings.sounds) fx.done(); void done(); }
    }, 200);
    return () => clearInterval(timer);
  }, [stage]);

  if (stage === 'plan') return <>
    <div class="body"><p class="task">Рассказ на время</p><h2>{t.ru}</h2>
      <p>Подумай минуту, что скажешь. Писать не нужно. Потом три круга: {t.secs.map(span).join(', ')}.</p>
      <h3>О чём рассказать</h3><List items={t.points} />
      <h3>Пригодится</h3><List items={t.useful} />
      {canRecord() && <label class="toggle"><span>Записывать себя<small>Запись остаётся на устройстве и пропадёт после выхода</small></span><input type="checkbox" role="switch" checked={rec} onChange={(e) => setRec((e.target as HTMLInputElement).checked)} /></label>}</div>
    <div class="foot"><button type="button" class="btn primary wide" data-enter disabled={busy} onClick={() => void begin(0)}>Начать: {span(t.secs[0])}</button></div></>;

  if (stage === 'talk') return <>
    <div class="body center"><p class="task">Круг {round + 1} из 3</p>
      <div class="timer" role="timer" aria-label={`Осталось ${left} секунд`}><Ring value={left / t.secs[round]} size={168} width={10} /><b>{clock(left)}</b></div>
      <p class="muted">{msg || (stop.current ? 'Запись идёт. Забылось слово? Скажи по-другому и не останавливайся.' : 'Говори вслух. Забылось слово? Скажи по-другому и не останавливайся.')}</p>
      {round === 0 ? <List items={t.points} ru={false} /> : round === 1 ? <ul class="keys">{t.points.map((x) => <li key={x.ja}>{x.ru}</li>)}</ul> : <p>Теперь без плана.</p>}</div>
    <div class="foot"><button type="button" class="btn ghost wide" onClick={() => void done()}>Закончить раньше</button></div></>;

  const last = round === 2;
  return <>
    <div class="body center"><p class="task">Круг {round + 1} из 3</p><h2>{last ? 'Послушай, что изменилось' : 'Где пришлось остановиться?'}</h2>
      <p>{last ? 'Сравни первый круг с третьим. Обычно пауз становится меньше, а речь быстрее.' : `Подсмотри нужное слово и расскажи то же самое за ${span(t.secs[round + 1])}.`}</p>
      {tapes.map((x, i) => x && (last || i === round) && <figure key={x} class="tape"><figcaption>Круг {i + 1}, {span(t.secs[i])}</figcaption><audio controls src={x} /></figure>)}
      {!last && <List items={t.useful} />}</div>
    <div class="foot"><button type="button" class="btn primary wide" data-enter disabled={busy || tapes.length <= round} onClick={() => { if (last) submit({ ok: true, silent: true, spoken: 3 }); else void begin(round + 1); }}>{last ? 'Готово' : `Дальше: ${span(t.secs[round + 1])}`}</button></div></>;
}
