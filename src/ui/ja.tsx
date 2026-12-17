import { Fragment } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { bare, kana, kata, moras, romaji, ruby, strip, tokens } from '../../shared/jp.js';
import { getProgress, knownSegs, setSettings, useStore } from '../lib/store';
import type { Furi, Word } from '../lib/types';

/** Японский текст из разметки: слова не рвутся на переносе, чтения стоят над иероглифами. raw: совсем без чтений. */
export function Ja({ m, raw, all }: { m: string; raw?: boolean; all?: boolean }) {
  const furi = raw ? 'off' : all ? 'all' : getProgress().settings.furi, known = furi === 'smart' ? knownSegs() : null;
  return <span lang="ja" class="ja">{tokens(m).map((t, i) => <span key={i} class="jt">{ruby(t).map((s, j) => (s.r && furi !== 'off' && !known?.has(`${s.t}[${s.r}]`)
    ? <ruby key={j}>{s.t}<rt>{s.r}</rt></ruby> : <Fragment key={j}>{s.t}</Fragment>))}</span>)}</span>;
}
const JP = /[぀-ヿ一-鿿]/;
/** Строка, про которую заранее неизвестно, японская она или русская. */
export const Text = ({ m, raw }: { m: string; raw?: boolean }) => (JP.test(m) ? <Ja m={m} raw={raw} /> : <>{m}</>);

const FURI: { id: Furi; title: string; about: string }[] = [
  { id: 'all', title: 'Все чтения', about: 'Чтения над всеми иероглифами' },
  { id: 'smart', title: 'Только новые', about: 'У прочно выученных слов чтение прячется' },
  { id: 'off', title: 'Без чтений', about: 'Только иероглифы' },
];
export { FURI };
/** Кнопка в шапке урока: быстро показать или убрать чтения. */
export function FuriButton() {
  const { p } = useStore(), now = FURI.findIndex((f) => f.id === p.settings.furi);
  return <button type="button" class={`furi ${p.settings.furi}`} aria-label={`Чтения: ${FURI[now].title}. Переключить`} title={FURI[now].about} onClick={() => setSettings({ furi: FURI[(now + 1) % 3].id })}>
    <ruby>字<rt>{p.settings.furi === 'off' ? '' : p.settings.furi === 'smart' ? '··' : 'じ'}</rt></ruby></button>;
}

/** Как идёт тон по слову. Линия сверху: высокие слоги, уголок: место, где голос падает. */
export function Pitch({ word }: { word: Word }) {
  if (word.p === undefined) return null;
  const list = moras(kana(word.ja[0])), n = word.p;
  const high = (i: number) => (n === 1 ? i === 0 : i > 0 && (n === 0 || i < n));
  return <p class="pitch" lang="ja" aria-label={n === 0 ? 'Тон поднимается и не падает' : `Тон падает после слога ${n}`}>{list.map((m, i) => <span key={i} class={`${high(i) ? 'hi' : ''} ${n === i + 1 ? 'drop' : ''}`}>{m}</span>)}{n === 0 && <i />}</p>;
}

// ——— ввод ———
const ROWS = ['あかさたなはまやらわ', 'いきしちにひみ　り　', 'うくすつぬふむゆるを', 'えけせてねへめ　れ　', 'おこそとのほもよろん'];
/** Знак меняется по кругу: か → が, は → ば → ぱ, つ → っ → づ. */
const CYCLE = ['かが', 'きぎ', 'くぐ', 'けげ', 'こご', 'さざ', 'しじ', 'すず', 'せぜ', 'そぞ', 'ただ', 'ちぢ', 'つっづ', 'てで', 'とど', 'はばぱ', 'ひびぴ', 'ふぶぷ', 'へべぺ', 'ほぼぽ', 'やゃ', 'ゆゅ', 'よょ', 'あぁ', 'いぃ', 'うぅゔ', 'えぇ', 'おぉ'];
const turn = (s: string) => { const c = s.at(-1) ?? '', g = CYCLE.find((x) => x.includes(c)); return g && c ? s.slice(0, -1) + g[(g.indexOf(c) + 1) % g.length] : s; };
let padOpen = false;

type InputProps = { value: string; set: (v: string) => void; locked?: boolean; onEnter: () => void; label: string; short?: boolean; placeholder?: string; calm?: boolean };
/** Поле для японского: латиница превращается в кану на ходу, подходит и японская клавиатура, и своя, нарисованная. */
/** calm: не забирать курсор при появлении. */
export function JaInput({ value, set, locked, onEnter, label, short, placeholder, calm }: InputProps) {
  const ref = useRef<any>(null);
  const [pad, setPad] = useState(padOpen), [kat, setKat] = useState(false);
  // На телефоне клавиатура сама не выскакивает, чтобы не закрывать задание.
  useEffect(() => { if (!calm && matchMedia("(hover: hover)").matches) ref.current?.focus(); }, []);
  const input = (e: Event) => {
    const el = e.target as HTMLInputElement, end = el.selectionStart === el.value.length;
    // Пока клавиатура телефона или японский ввод дописывают слово, поле не трогаем: кану покажет строка ниже.
    if ((e as InputEvent).isComposing || !end) return set(el.value);
    const v = romaji(el.value);
    if (v !== el.value) el.value = v;
    set(v);
  };
  const put = (c: string) => set(romaji(value, true) + (kat ? kata(c) : c));
  const common = {
    ref, value, disabled: locked, lang: 'ja', 'aria-label': label, placeholder: placeholder ?? 'sakura → さくら',
    autocapitalize: 'off' as const, autocomplete: 'off' as const, autocorrect: 'off', spellcheck: false, enterkeyhint: 'done' as const,
    onInput: input, onCompositionEnd: (e: Event) => { const v = romaji((e.target as HTMLInputElement).value); (e.target as HTMLInputElement).value = v; set(v); },
    onKeyDown: (e: KeyboardEvent) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); e.stopPropagation(); onEnter(); } },
  };
  const live = romaji(value, true);
  return <div class="ja-input">
    <div class="ja-field">{short ? <input type="text" {...common} /> : <textarea rows={2} {...common} />}
      <button type="button" class={`pad-btn ${pad ? 'on' : ''}`} aria-pressed={pad} aria-label="Клавиатура каны" disabled={locked} onPointerDown={(e) => e.preventDefault()} onClick={() => { padOpen = !pad; setPad(!pad); }} lang="ja">あ</button></div>
    {live !== value && strip(live) !== '' && <p class="live-kana" lang="ja" aria-live="polite">{live}</p>}
    {pad && !locked && <div class="pad" onPointerDown={(e) => e.preventDefault()}>
      {ROWS.flatMap((r, i) => [...r].map((c, j) => (c === '　' ? <span key={`${i}${j}`} /> : <button type="button" key={`${i}${j}`} lang="ja" tabIndex={-1} onClick={() => put(c)}>{kat ? kata(c) : c}</button>)))}
      <button type="button" class="w2" tabIndex={-1} aria-label="Чёрточки, кружок, маленький знак" onClick={() => set(kat ? kata(turn(hiraOf(value))) : turn(value))}>゛゜小</button>
      <button type="button" class="w2" tabIndex={-1} onClick={() => setKat(!kat)}>{kat ? 'あ' : 'ア'}</button>
      <button type="button" class="w2" tabIndex={-1} aria-label="Долгий гласный" onClick={() => put('ー')}>ー</button>
      <button type="button" class="w2" tabIndex={-1} aria-label="Запятая" onClick={() => put('、')}>、</button>
      <button type="button" class="w2" tabIndex={-1} aria-label="Стереть" onClick={() => set(value.slice(0, -1))}>⌫</button>
    </div>}
  </div>;
}
const hiraOf = (s: string) => s.replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 96));

/** Слово без разметки: для подписей и всплывающих сообщений. */
export { bare };
