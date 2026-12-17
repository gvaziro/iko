import { useState } from 'preact/hooks';
import { kana, markup, romaji, strip } from '../../shared/jp.js';
import { strength } from '../lib/srs';
import { addOwn, findOwn, OWN_LIMIT, ownWords, removeOwn, useStore } from '../lib/store';
import { bare } from '../lib/text';
import { Icon } from './art';
import { Say, Strength, toast, wordsN } from './common';
import { Ja, JaInput } from './ja';
import type { Session } from './player';

const KANJI = /[一-鿿々]/;
export function OwnWords({ start, onExit }: { start: (s: Session) => void; onExit: () => void }) {
  const { p } = useStore();
  const [word, setWord] = useState(''), [read, setRead] = useState(''), [ru, setRu] = useState(''), [err, setErr] = useState(''), [n, setN] = useState(0);
  const list = ownWords(p), w = strip(romaji(word, true)).slice(0, OWN_LIMIT.ja), need = KANJI.test(w);
  // Чтение ложится на иероглифы само: 引っ越し и ひっこし дают 引[ひ]っ越[こ]し.
  const ja = need ? markup(w, strip(romaji(read, true))) : w, twin = w ? findOwn(p, w) : undefined;
  const add = (e?: Event) => {
    e?.preventDefault();
    if (!w || !ru.trim() || twin) return;
    if (!ja) return setErr(read.trim() ? 'Чтение не подходит к этим иероглифам. Проверь, всё ли записано каной.' : 'Напиши, как это читается.');
    if (!addOwn(ja, ru)) return toast('Такое слово уже есть');
    toast(`«${w}» добавлено в повторение`);
    setWord(''); setRead(''); setRu(''); setErr(''); setN(n + 1);
  };
  // Сначала самые непрочные: их и правда стоит повторить.
  const train = [...list].sort((a, b) => (p.cards[a.id]?.s ?? 0) - (p.cards[b.id]?.s ?? 0)).slice(0, 12).map((o) => o.id);
  return <div class="page"><button type="button" class="back" onClick={onExit}><Icon name="back" /> Назад</button>
    <h1>Мои слова</h1>
    <p class="muted">Вывеска, сообщение от хозяйки квартиры, слово из разговора. Запиши, и оно придёт в повторение вместе со словами курса.</p>
    <form class="form block own-form" onSubmit={add} key={n}>
      <div class="field"><span>По-японски</span><JaInput short calm value={word} set={setWord} onEnter={add} label="Слово по-японски" placeholder="鍵 или kagi" /></div>
      {need && <div class="field"><span>Как читается</span><JaInput short calm value={read} set={(v) => { setRead(v); setErr(''); }} onEnter={add} label="Чтение" placeholder="kagi → かぎ" /></div>}
      <label>Перевод<input required maxLength={OWN_LIMIT.ru} autocapitalize="off" autocomplete="off" placeholder="ключ" value={ru} onInput={(e) => setRu((e.target as HTMLInputElement).value)} /></label>
      {twin && <p class="muted small">Уже есть: {twin.ru}</p>}
      {err && <p class="err" role="alert">{err}</p>}
      <button class="btn primary" disabled={!w || !ru.trim() || !!twin}>Добавить</button>
    </form>
    {list.length > 0 ? <>
      <div class="row between"><h2>{wordsN(list.length)}</h2><button type="button" class="btn small" onClick={() => start({ mode: 'review', ids: train })}>Повторить</button></div>
      <ul class="words">{list.map((o) => <li key={o.id}><Say text={o.ja} /><span class="w"><b><Ja m={o.ja} /></b><span>{o.ru}</span>{o.ctx && <span class="ctx"><Ja m={o.ctx} /></span>}</span><Strength n={strength(p.cards[o.id])} />
        <button type="button" class="icon-btn" aria-label={`Удалить слово ${bare(o.ja)}, ${kana(o.ja)}`} onClick={() => { removeOwn(o.id); toast(`«${bare(o.ja)}» удалено`); }}><Icon name="close" size={18} /></button></li>)}</ul>
    </> : <p class="muted">Пока пусто. Слова можно добавлять и прямо из историй: коснись незнакомого слова в тексте.</p>}
  </div>;
}
