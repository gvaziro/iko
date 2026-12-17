import { useEffect } from 'preact/hooks';
import { preload } from '../lib/audio';
import { course, packs, unitById, wordById } from '../lib/course';
import { partId, partWords, PARTS, ruOf } from '../lib/lesson';
import { strength } from '../lib/srs';
import { learnedCount, metCount, nextPart, packDone, packsNow, reached, storyRead, useStore } from '../lib/store';
import type { Pack, Word } from '../lib/types';
import { Icon } from './art';
import { plural, Say, Strength, wordsN } from './common';
import { Example } from './exercises';
import { Ja } from './ja';
import type { Session } from './player';

type Start = (s: Session) => void;

/** Строка слова с примером: в наборе и в справочнике. */
export function PackWord({ word }: { word: Word }) {
  const { p } = useStore();
  return <li><Say text={word.ja[0]} /><span class="w"><b>{word.ja.map((x, i) => <span key={x}>{i > 0 && ' / '}<Ja m={x} /></span>)}</b><span>{ruOf(word)}{word.note ? ` (${word.note})` : ''}</span><span class="ctx"><Example word={word} /></span></span><Strength n={strength(p.cards[word.id])} /></li>;
}

function PackRow({ pack, onOpen }: { pack: Pack; onOpen: () => void }) {
  const { p } = useStore();
  const n = packDone(p, pack);
  return <button type="button" class="story-row" onClick={onOpen}>
    <span class="unit-icon" aria-hidden="true">{pack.icon}</span>
    <span class="unit-name"><b>{pack.ru}</b><span><Ja m={pack.title} /></span></span>
    {n === 3 ? <span class="badge" aria-label="Пройдено"><Icon name="check" size={16} /></span> : n > 0 ? <span class="muted small">{n} из 3</span> : null}
  </button>;
}

export function Packs({ open, onExit }: { open: (k: Pack) => void; onExit: () => void }) {
  const { p } = useStore();
  const now = packsNow(p, 3), groups = [...new Set(packs.map((k) => k.group))];
  const met = metCount(p), all = wordById.size;
  return <div class="page"><button type="button" class="back" onClick={onExit}><Icon name="back" /> Назад</button>
    <h1>Слова по темам</h1>
    <p class="muted">{packs.length} {plural(packs.length, 'набор', 'набора', 'наборов')} по 24 слова, у каждого слова свой пример. Бери то, что нужно сейчас: про рестораны перед поездкой, про больницу перед приёмом.</p>
    <div class="bar" role="img" aria-label={`Встречались ${met} из ${all} слов`}><i style={{ width: `${(met / all) * 100}%` }} /></div>
    <p class="small muted">Встречались {met} из {all}, прочно в памяти {learnedCount(p)}.</p>
    {now.length > 0 && <><h2>Сейчас по силам</h2><div class="list">{now.map((k) => <PackRow key={k.id} pack={k} onOpen={() => open(k)} />)}</div></>}
    {groups.map((g) => <section key={g} class="pack-group"><h2>{g}</h2><div class="list">{packs.filter((k) => k.group === g).map((k) => <PackRow key={k.id} pack={k} onOpen={() => open(k)} />)}</div></section>)}
  </div>;
}

export function PackView({ pack, start, onExit }: { pack: Pack; start: Start; onExit: () => void }) {
  const { p } = useStore();
  const next = nextPart(p, pack), ready = reached(p, pack.after);
  // Открытый набор сразу скачивает свой звук, и дальше его можно учить без сети.
  useEffect(() => preload(pack.words.flatMap((w) => [w.ja[0], w.ex!.ja])), [pack]);
  const tales = course.stories.filter((s) => s.packs?.includes(pack.id));
  return <div class="page"><button type="button" class="back" onClick={onExit}><Icon name="back" /> Назад</button>
    <h1>{pack.ru}</h1>
    <p class="muted"><span><Ja m={pack.title} /></span>, {wordsN(pack.words.length)}</p>
    {!ready && <p class="block small">Примеры будут понятнее после темы «{unitById.get(pack.after)!.ru}». Учить слова можно и сейчас, перевод везде есть.</p>}
    <div class="list">{PARTS.map((i) => {
      const done = !!p.lessons[partId(pack, i)], w = partWords(pack, i);
      return <button type="button" key={i} class={`story-row ${i === next ? 'next' : ''}`} onClick={() => start({ mode: 'pack', pack, part: i })}>
        <span class="unit-name"><b>Часть {i + 1}</b><span>{w.slice(0, 3).map((x, j) => <span key={x.id}>{j > 0 && ', '}<Ja m={x.ja[0]} /></span>)}…</span></span>
        {done ? <span class="badge" aria-label="Пройдено"><Icon name="check" size={16} /></span> : <Icon name="play" size={18} />}</button>;
    })}</div>
    {tales.length > 0 && <><h2>Эти слова в рассказе</h2><div class="list">{tales.map((s) => <button type="button" key={s.id} class="story-row" onClick={() => start({ mode: 'story', story: s })}>
      <span class="unit-icon" aria-hidden="true">{s.icon}</span><span class="unit-name"><b><Ja m={s.title} /></b><span>{s.ru}</span></span>
      {storyRead(p, s) ? <span class="badge" aria-label="Прочитано"><Icon name="check" size={16} /></span> : <Icon name="book" size={20} />}</button>)}</div></>}
    <h2>Все слова набора</h2>
    <ul class="words">{pack.words.map((w) => <PackWord key={w.id} word={w} />)}</ul>
  </div>;
}
