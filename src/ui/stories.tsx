import { useEffect, useRef, useState } from 'preact/hooks';
import { flat, kana } from '../../shared/jp.js';
import { play, preload, stopAudio } from '../lib/audio';
import { ruOf, tapWord } from '../lib/lesson';
import { addOwn, findOwn, learnWord, useStore } from '../lib/store';
import type { Story } from '../lib/types';
import { bare, parseForm, strip, tokens } from '../lib/text';
import { Icon } from './art';
import { Dialog, Say, toast } from './common';
import { Ja, Text } from './ja';

const MARK = /[。、！？…「」『』]/g;
/** word: как стоит в тексте. ja, rus, id: что учить, у изменённой формы это словарная. */
type Pick = { word: string; note?: string; ja: string; rus: string; id?: string; line: number };

/** Текст истории: слушать подряд, касаться слов, открывать перевод. */
export function StoryText({ story }: { story: Story }) {
  const { p } = useStore();
  const [now, setNow] = useState(-1);
  const [slow, setSlow] = useState(false);
  const [text, setText] = useState(true);
  const [ru, setRu] = useState(false);
  const [pick, setPick] = useState<Pick | null>(null);
  const run = useRef(0), slowRef = useRef(false);
  const list = useRef<HTMLOListElement>(null);
  slowRef.current = slow;
  useEffect(() => { preload(story.lines.slice(0, 6).map((l) => l.ja)); return () => { run.current++; stopAudio(); }; }, []);
  useEffect(() => { if (now >= 0) list.current?.children[now]?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }, [now]);

  const stop = () => { run.current++; stopAudio(); setNow(-1); };
  const from = async (start: number) => {
    const id = ++run.current;
    for (let i = start; i < story.lines.length; i++) {
      setNow(i);
      preload(story.lines.slice(i + 1, i + 3).map((l) => l.ja));
      const ok = await play(story.lines[i].ja, { slow: slowRef.current });
      if (run.current !== id) return;
      if (!ok) { toast('Нет звука: запись не загрузилась'); break; }
      await new Promise((r) => setTimeout(r, slowRef.current ? 700 : 350));
      if (run.current !== id) return;
    }
    setNow(-1);
  };
  const tap = (raw: string, line: number) => {
    const word = raw.replace(MARK, ''), hit = tapWord(story.dict, word);
    stop();
    if (!hit) return void play(story.lines[line].ja, { slow });
    const w = hit.word, form = w && strip(bare(word)) !== strip(bare(w.ja[0])) ? parseForm(flat(kana(word))).find((f) => f.dict === w.ja[0]) : undefined;
    setPick({ word, note: form?.note, ja: w ? w.ja[0] : word, rus: w ? ruOf(w) : hit.ru, id: w?.id, line });
  };
  const saved = pick && (pick.id ? !!p.cards[pick.id] : !!findOwn(p, pick.ja));
  return <>
    <div class="row wrap">
      <button type="button" class="btn small" onClick={() => (now >= 0 ? stop() : void from(0))}><Icon name={now >= 0 ? 'stop' : 'play'} /> {now >= 0 ? 'Стоп' : 'Слушать'}</button>
      <button type="button" class={`btn small ${slow ? '' : 'ghost'}`} aria-pressed={slow} onClick={() => setSlow(!slow)}>Медленнее</button>
      <button type="button" class="btn small ghost" onClick={() => setText(!text)}>{text ? 'Скрыть текст' : 'Показать текст'}</button>
      {text && <button type="button" class={`btn small ${ru ? '' : 'ghost'}`} aria-pressed={ru} onClick={() => setRu(!ru)}>Перевод</button>}
    </div>
    <ol class="reader" ref={list}>{story.lines.map((l, i) => <li key={i} class={now === i ? 'now' : ''}>
      <button type="button" class="from" aria-label={`Слушать с предложения ${i + 1}`} onClick={() => void from(i)}><Icon name="play" size={14} /></button>
      <div><p class={text ? '' : 'blur'} aria-hidden={!text}>{tokens(l.ja).map((w, j) => <span key={j} role="button" tabIndex={text ? 0 : -1} class={`w ${tapWord(story.dict, w) ? '' : 'name'}`}
        onClick={() => text && tap(w, i)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); tap(w, i); } }}><Ja m={w} /></span>)}</p>
        {text && ru && <p class="ru">{l.ru}</p>}</div></li>)}</ol>
    {pick && <Dialog label="Перевод слова" onClose={() => setPick(null)}>
      <div class="row"><Say text={pick.ja} /><div><h2><Ja m={pick.word} all /></h2><p>{pick.rus}</p></div></div>
      {pick.note && <p class="note"><Ja m={pick.ja} all />: {pick.note}</p>}
      <div class="row quote"><Say text={story.lines[pick.line].ja} /><div><p><Ja m={story.lines[pick.line].ja} /></p><p class="muted small">{story.lines[pick.line].ru}</p></div></div>
      <div class="col">
        {saved ? <p class="muted">{pick.id ? 'Это слово уже в повторении.' : 'Это слово уже в «Моих словах».'}</p>
          : pick.id ? <button type="button" class="btn wide" onClick={() => { learnWord(pick.id!); toast(`«${bare(pick.ja)}» теперь в повторении`); setPick(null); }}>Повторять: <Text m={pick.ja} /></button>
          : <button type="button" class="btn wide" onClick={() => { if (addOwn(pick.ja, pick.rus, story.lines[pick.line].ja)) toast(`«${bare(pick.ja)}» теперь в «Моих словах»`); setPick(null); }}>Добавить в мои слова</button>}
        <form method="dialog"><button class="btn primary wide">Читать дальше</button></form>
      </div></Dialog>}
  </>;
}
