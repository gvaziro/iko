import { useEffect, useRef, useState } from 'preact/hooks';
import { play, preload, stopAudio } from '../lib/audio';
import { canRecognize, listen } from '../lib/speech';
import { heard, kana, tokens } from '../lib/text';
import { Icon } from './art';
import { Say } from './common';
import { DialogueLines, type ExProps, Heard } from './exercises';
import { Ja } from './ja';

const ROUNDS = ['', 'Реплики перед глазами', 'Только первые знаки', 'Только смысл по-русски'];
const times: number[] = []; // секунды прошлых кругов этого диалога
const sec = (n: number) => (n < 60 ? `${n} с` : `${Math.floor(n / 60)} мин ${n % 60} с`);
/** «お茶 を 飲みます。» превращается в «お… を の…»: чтение первого слога, частицы остаются. */
const firstSigns = (m: string) => tokens(m).map((t) => { const k = kana(t); return k.replace(/[。、！？…]/g, '').length < 3 ? k : `${k[0]}…`; }).join(' ');

export function Role({ ex, submit }: ExProps<'role'>) {
  const lines = ex.unit.dialogue.lines;
  const [i, setI] = useState(0);
  const [rec, setRec] = useState(false);
  const [live, setLive] = useState('');
  const [words, setWords] = useState<{ w: string; hit: boolean }[] | null>(null);
  const [asr, setAsr] = useState(canRecognize());
  const [msg, setMsg] = useState('');
  const [begun, setBegun] = useState(false);
  const started = useRef(0), spoken = useRef(0), alive = useRef(true);
  const stop = useRef<(() => void) | null>(null);
  const line = lines[i], mine = line?.who === ex.who, over = i >= lines.length;

  useEffect(() => { if (ex.round === 1) times.length = 0; preload(lines.map((l) => l.ja)); return () => { alive.current = false; stop.current?.(); stopAudio(); }; }, []);
  useEffect(() => {
    if (!begun) return;
    if (over) { times[ex.round - 1] = Math.round((Date.now() - started.current) / 1000); setMsg('end'); return; }
    if (mine) return;
    let on = true;
    void play(line.ja).then(() => setTimeout(() => { if (on && alive.current) setI(i + 1); }, 250));
    return () => { on = false; };
  }, [i, begun]);

  const advance = () => { stopAudio(); setWords(null); setMsg(''); setLive(''); setI(i + 1); };
  const speak = async () => {
    if (rec) return stop.current?.();
    stopAudio(); setWords(null); setMsg(''); setLive(''); setRec(true);
    const l = listen(setLive);
    stop.current = l.stop;
    const r = await l.result;
    stop.current = null;
    if (!alive.current) return;
    setRec(false); setLive('');
    if (!r.ok) {
      if (r.why === 'unavailable') { setAsr(false); setMsg('Распознавание речи недоступно. Говори вслух и отмечай сам.'); }
      else setMsg(r.why === 'denied' ? 'Нет доступа к микрофону. Можно говорить и без него.' : 'Ничего не слышно. Попробуй ещё раз.');
      return;
    }
    const best = r.texts.map((t) => heard(t, line.ja)).sort((x, y) => y.score - x.score)[0];
    if (best.score >= 0.7) { spoken.current++; return advance(); }
    setWords(best.words);
    setMsg('Красное не расслышалось. Послушай образец и повтори или иди дальше.');
    void play(line.ja);
  };

  if (!begun) return <>
    <div class="body center"><p class="task">Круг {ex.round} из 3</p><h2>{ROUNDS[ex.round]}</h2>
      <p>{ex.round === 1 ? <>Твоя роль: <b>{ex.who}</b>. Остальные реплики скажет приложение, а свои произноси вслух.</> : ex.round === 2 ? 'Тот же диалог, но текст спрятан. Старайся говорить быстрее, чем в первый раз.' : 'Теперь по памяти. Говори как получится: можно другими словами, главное не останавливаться.'}</p>
      {times.length > 0 && ex.round > 1 && <p class="muted">Прошлый круг: {sec(times[ex.round - 2])}</p>}</div>
    <div class="foot"><button type="button" class="btn primary wide" data-enter onClick={() => { started.current = Date.now(); setBegun(true); }}>Начать</button></div></>;
  if (over) {
    const t = times[ex.round - 1], prev = times[ex.round - 2];
    return <><div class="body center"><p class="task">Круг {ex.round} из 3</p><h2 class="huge">{sec(t ?? 0)}</h2>
      {prev !== undefined && t !== undefined && <p>{t < prev ? `На ${sec(prev - t)} быстрее, чем в прошлый раз` : 'Без подсказок всегда медленнее. Это нормально'}</p>}</div>
      <div class="foot"><button type="button" class="btn primary wide" data-enter onClick={() => submit({ ok: true, silent: true, spoken: spoken.current })}>{ex.round < 3 ? 'Следующий круг' : 'Готово'}</button></div></>;
  }
  // Сказанное видно целиком: по репликам легче держать нить разговора.
  const past = lines.slice(Math.max(0, i - 3), mine ? i : i + 1);
  return <>
    <div class="body"><p class="task">{mine ? 'Твоя реплика' : 'Слушай'}</p>
      {past.length > 0 && <DialogueLines lines={past} a={lines[0].who} showText now={mine ? -1 : past.length - 1} onTap={(n) => void play(past[n].ja)} />}
      {mine && <div class="my-turn">
        {words ? <p class="ja-mid"><Heard words={words} /></p> : ex.round < 3 && <p class="ja-mid">{ex.round === 1 ? <Ja m={line.ja} /> : <span lang="ja">{firstSigns(line.ja)}</span>}</p>}
        <p class={ex.round === 3 ? 'ru-big' : 'muted'}>{line.ru}</p>
        {(msg || rec) && <p class="muted small" aria-live="polite">{rec ? live || 'Слушаю…' : msg}</p>}
      </div>}</div>
    {mine && <div class="foot role-foot">
      <Say text={line.ja} label="Подсказка: послушать свою реплику" />
      {asr && <button type="button" class={`btn ${rec ? 'stop' : 'primary'}`} data-enter onClick={() => void speak()}><Icon name={rec ? 'stop' : 'mic'} /> {rec ? 'Готово' : 'Сказать'}</button>}
      <button type="button" class={`btn ${asr ? 'ghost' : 'primary'}`} disabled={rec} {...(asr ? {} : { 'data-enter': true })} onClick={() => { if (!asr) spoken.current++; advance(); }}>{asr ? 'Дальше' : 'Сказано, дальше'}</button>
    </div>}</>;
}
