import type { ComponentChildren } from 'preact';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { fx, play, preload, stopAudio } from '../lib/audio';
import { bare, check, heard, type Note, sameWords, typed } from '../lib/text';
import { canRecognize, canRecord, listen, record } from '../lib/speech';
import { ruOf, shuffle } from '../lib/lesson';
import { kanjiBy, wordById } from '../lib/course';
import { getProgress } from '../lib/store';
import type { Exercise, Line, Word } from '../lib/types';
import { formById, kindRu, verbBy } from '../lib/verbs';
import { Icon } from './art';
import { Say, TipBody } from './common';
import { Ja, JaInput, Pitch, Text } from './ja';
import { StoryText } from './stories';

export type Result = { ok: boolean; title?: string; answer?: string; ru?: string; say?: string; note?: string; silent?: boolean; score?: number; given?: string; why?: string; spoken?: number; known?: boolean };
export type ExProps<T extends Exercise['t']> = { ex: Extract<Exercise, { t: T }>; locked: boolean; submit: (r: Result) => void };

const NOTES: Record<Note, string> = {
  spell: 'Верно, но посмотри на запись:',
  typo: 'Верно, только с опиской:',
  order: 'Верно. Обычный порядок такой:',
  style: 'Верно. В этой фразе тон другой:',
  tail: 'Верно. В курсе с частицей на конце, она смягчает:',
};
const Check = ({ onClick, disabled, text = 'Проверить' }: { onClick: () => void; disabled?: boolean; text?: string }) => (
  <div class="foot"><button type="button" class="btn primary wide" disabled={disabled} onClick={onClick} data-enter>{text}</button></div>
);
/** Пример с выделенным словом. */
export const Example = ({ word }: { word: Word }) => {
  const { ja, at: [from, len] } = word.ex!;
  return <><Ja m={ja.slice(0, from)} /><b><Ja m={ja.slice(from, from + len)} all /></b><Ja m={ja.slice(from + len)} /></>;
};

export function Intro({ ex, submit }: ExProps<'intro'>) {
  const w = ex.word, v = verbBy.get(bare(w.ja[0]));
  useEffect(() => { void play(w.ja[0]); }, []);
  return <>
    <div class="body center">
      <p class="task">Новое слово</p>
      <div class="word-card">
        <Say text={w.ja[0]} big />
        <p class="ja-big"><Ja m={w.ja[0]} all /></p>
        <Pitch word={w} />
        {w.ja.length > 1 && <p class="muted">или {w.ja.slice(1).map((x, i) => <span key={x}>{i > 0 && ', '}<Ja m={x} all /></span>)}</p>}
        <p class="ru-big">{w.ru.join(', ')}</p>
        {v && <p class="muted small">{kindRu(v)}</p>}
        {w.note && <p class="note"><Text m={w.note} /></p>}
        <Say text={w.ja[0]} slow />
      </div>
      {w.ex && <div class="row quote"><Say text={w.ex.ja} label="Послушать пример" /><div><p><Example word={w} /></p><p class="muted small">{w.ex.ru}</p></div></div>}
      <p class="muted">Повтори вслух два раза</p>
    </div>
    <div class="foot col"><button type="button" class="btn primary wide" data-enter onClick={() => submit({ ok: true, silent: true })}>Дальше</button>
      {ex.skippable && <button type="button" class="btn ghost wide" onClick={() => submit({ ok: true, silent: true, known: true })}>Уже знаю</button>}</div>
  </>;
}

export function Tip({ ex, submit }: ExProps<'tip'>) {
  return <>
    <div class="body"><p class="task">Правило</p><h2>{ex.unit.tip.title}</h2><TipBody body={ex.unit.tip.body} /></div>
    <Check text="Понятно, тренируемся" onClick={() => submit({ ok: true, silent: true })} />
  </>;
}

type OptionsProps = { options: string[]; picked: string | null; answer: string; locked: boolean; onPick: (o: string) => void; raw?: boolean; big?: boolean };
export function Options({ options, picked, answer, locked, onPick, raw, big }: OptionsProps) {
  return <div class={`options ${big ? 'signs' : ''}`} role="group">{options.map((o, i) => (
    <button type="button" key={o} data-key={i + 1} disabled={locked}
      class={`option ${picked === o ? 'picked' : ''} ${locked && o === answer ? 'right' : ''} ${locked && picked === o && o !== answer ? 'wrong' : ''}`}
      onClick={() => onPick(o)}><span class="num">{i + 1}</span><span><Text m={o} raw={raw} /></span></button>
  ))}</div>;
}

/** Что значит выбранный неверный вариант: тогда ошибка учит сразу двум словам. */
function meaning(o: string): string | undefined {
  const k = kanjiBy.get(o)?.kanji;
  if (k) return `${o} значит «${k.ru}».`;
  for (const { word } of wordById.values()) {
    if (word.ja[0] === o) return `${bare(o)} значит «${ruOf(word)}».`;
    if (ruOf(word) === o) return `«${o}» по-японски ${bare(word.ja[0])}.`;
  }
}
const ASK = { 'audio-ru': 'Что ты слышишь?', 'ru-ja': 'Как это по-японски?', 'ja-ru': 'Что это значит?', 'ja-ja': 'Как это читается?', 'audio-ja': 'Что ты слышишь?' };
export function Choice({ ex, locked, submit }: ExProps<'choice'>) {
  const [pick, setPick] = useState<string | null>(null);
  const ear = ex.dir === 'audio-ru' || ex.dir === 'audio-ja', look = ex.dir === 'ja-ru' || ex.dir === 'ja-ja';
  // Чтение проверяется глазами: звук до ответа подсказал бы его.
  useEffect(() => { if (ear || (ex.dir === 'ja-ru' && !ex.raw)) void play(ex.say); }, []);
  const go = (o: string) => {
    const ok = o === ex.answer, back = ex.dir === 'ru-ja';
    setPick(o);
    if (back && !ex.raw && !ok) void play(o); else if (!ear) void play(ex.say);
    submit({ ok, say: ex.say, why: ok || ex.latin || ex.dir === 'ja-ja' ? undefined : meaning(o),
      answer: back || ex.dir === 'audio-ja' ? ex.answer : ex.raw && ex.dir === 'ja-ru' ? ex.prompt : ex.say,
      ru: ok ? undefined : back || ex.dir === 'audio-ja' ? ex.prompt : ex.dir === 'ja-ja' && !ex.latin ? undefined : ex.answer });
  };
  return <div class="body">
    <p class="task">{ex.label ?? ASK[ex.dir]}</p>
    <div class="prompt">
      {ear ? <div class="row"><Say text={ex.say} big /><Say text={ex.say} slow /></div>
        : look ? <>{!ex.raw && <Say text={ex.say} />}<p class={[...ex.prompt].length === 1 || ex.latin ? 'kanji-big' : 'ja-big'}><Ja m={ex.prompt} raw={ex.raw} /></p></>
          : <p class="ru-big">{ex.prompt}</p>}
    </div>
    <Options options={ex.options} picked={pick} answer={ex.answer} locked={locked} onPick={go} raw={ex.raw} big={ex.big || ex.latin} />
  </div>;
}

export function Match({ ex, submit }: ExProps<'match'>) {
  const left = useMemo(() => shuffle(ex.pairs.map((p) => p.ja)), []);
  const right = useMemo(() => shuffle(ex.pairs.map((p) => p.ru)), []);
  const [a, setA] = useState<string | null>(null);
  const [b, setB] = useState<string | null>(null);
  const [done, setDone] = useState<string[]>([]);
  const [bad, setBad] = useState(false);
  const ruFor = (ja: string) => ex.pairs.find((p) => p.ja === ja)!.ru;
  const pair = (ja: string | null, ru: string | null) => {
    setA(ja); setB(ru);
    if (!ja || !ru) return;
    if (ruFor(ja) === ru) {
      const d = [...done, ja];
      if (getProgress().settings.sounds) fx.right();
      setDone(d); setA(null); setB(null);
      if (d.length === ex.pairs.length) setTimeout(() => submit({ ok: true, silent: true }), 450);
    } else {
      setBad(true);
      setTimeout(() => { setBad(false); setA(null); setB(null); }, 500);
    }
  };
  const cls = (sel: boolean, gone: boolean) => `option ${sel ? (bad ? 'wrong' : 'picked') : ''} ${gone ? 'gone' : ''}`;
  return <div class="body">
    <p class="task">Найди пары</p>
    <div class="match">
      <div>{left.map((t) => { const gone = done.includes(t); return <button type="button" key={t} disabled={gone || bad} class={cls(a === t, gone)} onClick={() => { void play(t); pair(t, b); }}><Ja m={t} raw={ex.raw} /></button>; })}</div>
      <div>{right.map((t) => { const gone = done.some((d) => ruFor(d) === t); return <button type="button" key={t} disabled={gone || bad} class={cls(b === t, gone)} onClick={() => pair(a, t)}>{t}</button>; })}</div>
    </div>
  </div>;
}

const GiveUp = ({ text, onGiveUp, onCheck, disabled }: { text: string; onGiveUp: () => void; onCheck: () => void; disabled: boolean }) => (
  <div class="foot two"><button type="button" class="btn ghost" onClick={onGiveUp}>{text}</button><button type="button" class="btn primary" disabled={disabled} onClick={onCheck}>Проверить</button></div>
);

export function TypeIt({ ex, locked, submit }: ExProps<'type'>) {
  const [v, setV] = useState(''), read = ex.read !== undefined;
  const go = () => {
    if (locked || !typed(v)) return;
    const r = check(v, ex.answers, ex.strict);
    const say = ex.say ?? r.best;
    void play(say);
    submit({ ok: r.ok, answer: r.best, ru: read ? ex.read : undefined, note: r.note && NOTES[r.note], say, given: v });
  };
  return <>
    <div class="body"><p class="task">{read ? 'Прочитай и запиши каной или латиницей' : 'Напиши по-японски'}</p>
      <div class="prompt">{read ? <p class="ja-big"><Ja m={ex.prompt} raw /></p> : <p class="ru-big"><Text m={ex.prompt} /></p>}</div>
      <JaInput value={v} set={setV} locked={locked} onEnter={go} label={read ? 'Чтение' : 'Перевод'} short={bare(ex.answers[0]).length < 12} /></div>
    {!locked && <GiveUp text="Не знаю" disabled={!typed(v)} onCheck={go} onGiveUp={() => { void play(ex.answers[0]); submit({ ok: false, title: 'Запомни:', answer: ex.answers[0], ru: ex.read, say: ex.answers[0] }); }} />}
  </>;
}

export function Dictation({ ex, locked, submit }: ExProps<'dictation'>) {
  const [v, setV] = useState('');
  const text = ex.answers[0];
  useEffect(() => { void play(text); }, []);
  const go = () => {
    if (locked || !typed(v)) return;
    const r = check(v, ex.answers);
    submit({ ok: r.ok, answer: r.best, ru: ex.ru, note: r.note && NOTES[r.note], say: r.best, given: v });
  };
  return <>
    <div class="body"><p class="task">Напиши, что слышишь</p>
      <div class="prompt"><div class="row"><Say text={text} big /><Say text={text} slow /></div></div>
      <JaInput value={v} set={setV} locked={locked} onEnter={go} label="Диктант" placeholder="Каной или латиницей" /></div>
    {!locked && <GiveUp text="Не разобрать" disabled={!typed(v)} onCheck={go} onGiveUp={() => submit({ ok: false, title: 'Вот что было сказано:', answer: text, ru: ex.ru, say: text })} />}
  </>;
}

export function Build({ ex, locked, submit }: ExProps<'build'>) {
  const [used, setUsed] = useState<number[]>([]);
  const toRu = ex.dir === 'ja-ru';
  useEffect(() => { if (ex.dir !== 'ru-ja') void play(ex.say); }, []);
  const text = used.map((i) => ex.tiles[i]).join(' ');
  const go = () => {
    const r = toRu ? { ok: ex.answers.some((a) => sameWords(a, text)), best: ex.answers[0], note: undefined } : check(text, ex.answers);
    if (!toRu) void play(r.best);
    submit({ ok: r.ok, answer: r.best, ru: ex.dir === 'audio-ja' ? ex.prompt : undefined, say: ex.say, given: toRu ? undefined : text, note: r.note === 'order' ? NOTES.order : undefined });
  };
  return <>
    <div class="body"><p class="task">{ex.dir === 'audio-ja' ? 'Собери то, что слышишь' : toRu ? 'Собери перевод' : 'Собери фразу по-японски'}</p>
      <div class="prompt">{ex.dir === 'audio-ja' ? <div class="row"><Say text={ex.say} big /><Say text={ex.say} slow /></div>
        : toRu ? <><Say text={ex.say} /><p class="ja-mid"><Ja m={ex.prompt} /></p></>
          : <p class="ru-big">{ex.prompt}</p>}</div>
      <div class="answer-line" aria-label="Твой ответ">{used.map((i) => <button type="button" key={i} class="chip" disabled={locked} onClick={() => setUsed(used.filter((x) => x !== i))}><Text m={ex.tiles[i]} /></button>)}</div>
      <div class="bank">{ex.tiles.map((t, i) => <button type="button" key={i} class={`chip ${used.includes(i) ? 'spent' : ''}`} disabled={locked || used.includes(i)} onClick={() => setUsed([...used, i])}><Text m={t} /></button>)}</div>
    </div>
    {!locked && <Check disabled={!used.length} onClick={go} />}
  </>;
}

export function Gap({ ex, locked, submit }: ExProps<'gap'>) {
  const [v, setV] = useState('');
  const put = (x: string) => ex.text.replace('___', x);
  const verb = ex.verb && verbBy.get(bare(ex.verb.dict)), form = ex.verb && formById.get(ex.verb.form);
  const ru = ex.ru || (verb && `${bare(verb.dict)}: ${verb.ru}`);
  const [a, b] = ex.text.split('___');
  const done = (val: string) => {
    if (locked || !typed(val)) return;
    setV(val);
    const r = check(val, [ex.answer, ...(ex.also ?? [])], true);
    if (r.best === ex.answer || !r.ok) void play(ex.say);
    submit({ ok: r.ok, answer: put(r.ok ? r.best : ex.answer), ru, note: r.note && NOTES[r.note], say: r.best === ex.answer || !r.ok ? ex.say : undefined, given: put(val.trim()), why: r.ok ? undefined : ex.mean?.[val] });
  };
  return <>
    <div class="body"><p class="task">{ex.typed ? 'Впиши пропущенное' : ex.label}</p>
      <div class="prompt col"><p class="ja-mid"><Ja m={a} /><span class={`slot ${v ? 'full' : ''}`}>{v && (!ex.typed || locked) ? <Ja m={v} /> : ' '}</span><Ja m={b} /></p>
        {verb && form ? <><div class="row"><Say text={verb.dict} /><p><b><Ja m={verb.dict} all /></b> <span class="muted">{verb.ru}<br /><small>{kindRu(verb)}</small></span></p></div><p class="hint"><Ja m={form.ja} />, {form.ru}</p></>
          : <><p class="muted">{ru}</p>{ex.hint && <p class="hint"><Text m={ex.hint} /></p>}</>}</div>
      {ex.typed ? <JaInput value={v} set={setV} locked={locked} onEnter={() => done(v)} label="Пропущенное слово" short />
        : <Options options={ex.options} picked={v || null} answer={ex.answer} locked={locked} onPick={done} />}
    </div>
    {ex.typed && !locked && <GiveUp text="Не знаю" disabled={!typed(v)} onCheck={() => done(v)} onGiveUp={() => { void play(ex.say); submit({ ok: false, title: 'Запомни:', answer: put(ex.answer), ru, say: ex.say }); }} />}
  </>;
}

/** Фраза, в которой отмечено, какие слова расслышал телефон. */
export const Heard = ({ words }: { words: { w: string; hit: boolean }[] }) => <>{words.map((x, i) => <span key={i} class={x.hit ? 'hit' : 'miss'}><Ja m={x.w} /></span>)}</>;

export function Speak({ ex, submit, skipAll }: ExProps<'speak'> & { skipAll: () => void }) {
  const [mode, setMode] = useState<'idle' | 'rec' | 'review'>('idle');
  const [live, setLive] = useState('');
  const [words, setWords] = useState<{ w: string; hit: boolean }[] | null>(null);
  const [msg, setMsg] = useState('');
  const [tries, setTries] = useState(0);
  const [mine, setMine] = useState('');
  const [asr, setAsr] = useState(canRecognize());
  const stop = useRef<(() => void) | null>(null);
  useEffect(() => { void play(ex.ja); return () => stop.current?.(); }, []);
  useEffect(() => () => { if (mine) URL.revokeObjectURL(mine); }, [mine]);

  const startAsr = async () => {
    stopAudio(); setMsg(''); setLive(''); setWords(null); setMode('rec');
    const l = listen(setLive);
    stop.current = l.stop;
    const r = await l.result;
    stop.current = null; setMode('idle'); setLive('');
    if (!r.ok) {
      if (r.why === 'unavailable') { setAsr(false); setMsg('Распознавание речи здесь недоступно. Запиши себя и сравни на слух.'); }
      else setMsg(r.why === 'denied' ? 'Нет доступа к микрофону. Разреши его в настройках браузера.' : 'Ничего не слышно. Попробуй ещё раз, поближе к микрофону.');
      return;
    }
    const best = r.texts.map((t) => heard(t, ex.ja)).sort((x, y) => y.score - x.score)[0];
    setWords(best.words); setTries(tries + 1);
    if (best.score >= 0.7) submit({ ok: true, title: best.score === 1 ? 'Отлично сказано!' : 'Хорошо, тебя поймут!', answer: ex.ja, ru: ex.ru, say: ex.ja });
    else setMsg('Понятно не всё. Послушай ещё раз и повтори слова, выделенные красным.');
  };
  const startRec = async () => {
    stopAudio(); setMsg('');
    try {
      const r = await record();
      setMode('rec');
      const end = async () => { stop.current = null; setMine(await r.stop()); setMode('review'); };
      stop.current = () => void end();
      setTimeout(() => stop.current?.(), 8000);
    } catch { setMsg('Нет доступа к микрофону. Разреши его в настройках браузера.'); }
  };
  const compare = async () => { await play(ex.ja); await new Audio(mine).play().catch(() => {}); };
  const tap = () => {
    if (mode === 'rec') stop.current?.();
    else if (asr) void startAsr();
    else if (canRecord()) void startRec();
    else submit({ ok: true, silent: true });
  };
  return <>
    <div class="body center"><p class="task">Скажи вслух</p>
      <div class="prompt col"><div class="row"><Say text={ex.ja} /><Say text={ex.ja} slow /></div>
        <p class="ja-mid">{words ? <Heard words={words} /> : <Ja m={ex.ja} />}</p><p class="muted">{ex.ru}</p></div>
      {mode === 'review' ? <div class="col">
        <button type="button" class="btn" onClick={() => void compare()}><Icon name="play" /> Образец, потом я</button>
        <div class="row"><button type="button" class="btn ghost" onClick={() => setMode('idle')}>Ещё раз</button><button type="button" class="btn primary" onClick={() => submit({ ok: true, title: 'Записано', answer: ex.ja, ru: ex.ru })}>Похоже</button></div>
      </div> : <button type="button" class={`mic ${mode === 'rec' ? 'on' : ''}`} onClick={tap} aria-label={mode === 'rec' ? 'Остановить' : 'Говорить'}><Icon name={mode === 'rec' ? 'stop' : 'mic'} size={38} /></button>}
      <p class="muted live" aria-live="polite">{mode === 'rec' ? live || 'Слушаю…' : msg || (mode === 'idle' ? 'Нажми и говори' : 'Сравни себя с образцом')}</p>
    </div>
    <div class="foot two"><button type="button" class="btn ghost" onClick={skipAll}>Сейчас не могу говорить</button>{tries > 0 && <button type="button" class="btn" onClick={() => submit({ ok: true, silent: true })}>Дальше</button>}</div>
  </>;
}

type LinesProps = { a?: string; lines: Line[]; showText: boolean; showRu?: boolean; now?: number; onTap: (i: number) => void };
export function DialogueLines({ a, lines, showText, showRu, now, onTap }: LinesProps) {
  const first = a ?? lines[0]?.who;
  return <ol class="lines">{lines.map((l, i) => <li key={i} class={`${l.who === first ? 'a' : 'b'} ${now === i ? 'now' : ''}`}>
    <button type="button" onClick={() => onTap(i)} aria-label={`Реплика ${i + 1}, послушать`}>
      <span class="who">{l.who}</span><span class={showText ? '' : 'blur'} aria-hidden={!showText}><Ja m={l.ja} /></span>{showRu && <span class="ru">{l.ru}</span>}
    </button></li>)}</ol>;
}

export function DialoguePlayer({ lines }: { lines: Line[] }) {
  const [now, setNow] = useState(-1);
  const [text, setText] = useState(false);
  const [ru, setRu] = useState(false);
  const run = useRef(0);
  useEffect(() => () => { run.current++; stopAudio(); }, []);
  const all = async () => {
    const id = ++run.current;
    if (now >= 0) { stopAudio(); setNow(-1); return; }
    for (let i = 0; i < lines.length; i++) {
      setNow(i);
      await play(lines[i].ja);
      if (run.current === id) await new Promise((r) => setTimeout(r, 250));
      if (run.current !== id) return;
    }
    setNow(-1);
  };
  const one = async (i: number) => {
    const id = ++run.current;
    setNow(i);
    await play(lines[i].ja);
    if (run.current === id) setNow(-1);
  };
  return <>
    <div class="row wrap">
      <button type="button" class="btn" onClick={() => void all()}><Icon name={now >= 0 ? 'stop' : 'play'} /> {now >= 0 ? 'Стоп' : 'Слушать'}</button>
      <button type="button" class="btn ghost" onClick={() => setText(!text)}>{text ? 'Скрыть текст' : 'Показать текст'}</button>
      {text && <button type="button" class="btn ghost" onClick={() => setRu(!ru)}>{ru ? 'Без перевода' : 'Перевод'}</button>}
    </div>
    <DialogueLines lines={lines} showText={text} showRu={text && ru} now={now} onTap={(i) => void one(i)} />
  </>;
}

export function Story({ ex, submit }: ExProps<'story'>) {
  useEffect(() => preload(ex.unit.dialogue.lines.map((l) => l.ja)), []);
  return <>
    <div class="body"><p class="task">Диалог</p><h2>{ex.unit.dialogue.title}</h2><p class="muted">Сначала послушай без текста, потом открой его и проверь себя.</p><DialoguePlayer lines={ex.unit.dialogue.lines} /></div>
    <Check text="К вопросам" onClick={() => submit({ ok: true, silent: true })} />
  </>;
}

function Peek({ title, children }: { title: string; children: ComponentChildren }) {
  const [open, setOpen] = useState(false);
  return <details class="peek" onToggle={(e) => setOpen((e.currentTarget as HTMLDetailsElement).open)}><summary>{title}</summary>{open && children}</details>;
}

export function Read({ ex, submit }: ExProps<'read'>) {
  return <>
    <div class="body"><div><p class="task">{ex.story.ru}</p><h2><Ja m={ex.story.title} /></h2></div>
      <p class="muted">Коснись слова, чтобы увидеть перевод. Не всё понятно с первого раза, и это нормально: послушай ещё раз.</p>
      <StoryText story={ex.story} /></div>
    <Check text="К вопросам" onClick={() => submit({ ok: true, silent: true })} />
  </>;
}

export function Quiz({ ex, locked, submit }: ExProps<'quiz'>) {
  const [pick, setPick] = useState<string | null>(null);
  return <div class="body"><p class="task">{ex.story ? 'Вопрос по истории' : 'Вопрос по диалогу'}</p><div class="prompt"><p class="ru-big">{ex.q}</p></div>
    <Options options={ex.options} picked={pick} answer={ex.answer} locked={locked} onPick={(o) => { setPick(o); submit({ ok: o === ex.answer, answer: ex.answer }); }} />
    {ex.story ? <Peek title="Вернуться к тексту"><StoryText story={ex.story} /></Peek> : ex.unit && <Peek title="Послушать диалог ещё раз"><DialoguePlayer lines={ex.unit.dialogue.lines} /></Peek>}</div>;
}

export function Reply({ ex, locked, submit }: ExProps<'reply'>) {
  const [pick, setPick] = useState<string | null>(null);
  useEffect(() => { const l = ex.before.at(-1); if (l) void play(l.ja); }, []);
  const go = (o: string) => { setPick(o); void play(ex.line.ja); submit({ ok: o === ex.line.ja, answer: ex.line.ja, ru: ex.line.ru, say: ex.line.ja }); };
  return <div class="body"><p class="task">Какой ответ подходит?</p>
    <DialogueLines lines={ex.before} showText onTap={(i) => void play(ex.before[i].ja)} />
    <Options options={ex.options} picked={pick} answer={ex.line.ja} locked={locked} onPick={go} /></div>;
}

const SPEED_LEN = 60;
export function Speed({ ex, submit }: ExProps<'speed'>) {
  const [left, setLeft] = useState(SPEED_LEN);
  const [on, setOn] = useState(false);
  const [i, setI] = useState(0);
  const [score, setScore] = useState(0);
  const [flash, setFlash] = useState<{ o: string; ok: boolean } | null>(null);
  const it = ex.items[i];
  const opts = useMemo(() => (it ? shuffle([it.ru, ...it.wrong]) : []), [i]);
  const over = on && (left <= 0 || !it);
  useEffect(() => {
    if (!on) return;
    const end = Date.now() + SPEED_LEN * 1000;
    const t = setInterval(() => setLeft(Math.max(0, Math.ceil((end - Date.now()) / 1000))), 200);
    return () => clearInterval(t);
  }, [on]);
  const pick = (o: string) => {
    if (flash || over) return;
    const ok = o === it.ru;
    setFlash({ o, ok });
    if (ok) { setScore(score + 1); if (getProgress().settings.sounds) fx.right(); }
    setTimeout(() => { setFlash(null); setI(i + 1); }, ok ? 160 : 800);
  };
  if (!on) return <><div class="body center"><p class="task">На скорость</p><h2>60 секунд</h2><p>Слова ты уже знаешь. Теперь нужно узнавать их сразу, без перевода в голове. Ошибки ничего не стоят.</p></div><Check text="Поехали" onClick={() => setOn(true)} /></>;
  if (over) return <><div class="body center"><p class="task">{left > 0 ? 'Все слова пройдены' : 'Время вышло'}</p><h2 class="huge">{score}</h2><p>{left > 0 ? `из ${ex.items.length} верно, и ещё осталось время` : 'верных ответов за минуту'}</p></div><Check text="Дальше" onClick={() => submit({ ok: true, silent: true, score })} /></>;
  return <div class="body">
    <div class="speed-top"><span class="timer">{left}</span><div class="bar"><i style={{ width: `${(left / SPEED_LEN) * 100}%` }} /></div><b>{score}</b></div>
    <div class="prompt"><p class="ja-big"><Ja m={it.ja} /></p></div>
    <div class="options">{opts.map((o, n) => <button type="button" key={o} data-key={n + 1} class={`option ${flash && o === it.ru ? 'right' : ''} ${flash?.o === o && !flash.ok ? 'wrong' : ''}`} onClick={() => pick(o)}><span class="num">{n + 1}</span><span>{o}</span></button>)}</div>
  </div>;
}
