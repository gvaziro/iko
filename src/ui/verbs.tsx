import { useState } from 'preact/hooks';
import { play } from '../lib/audio';
import { unitById } from '../lib/course';
import { plain } from '../lib/lesson';
import { strength } from '../lib/srs';
import { useStore } from '../lib/store';
import { bare, kana } from '../lib/text';
import type { FormId } from '../lib/types';
import { formById, formOf, FORMS, kindRu, openForms, openVerbs, type Verb, VERBS, verbCard } from '../lib/verbs';
import { Icon } from './art';
import { Ja } from './ja';
import type { Session } from './player';

/** Все формы слова из тренажёра. first: та, о которой шла речь в задании. */
export function VerbTable({ v, first }: { v: Verb; first?: FormId }) {
  return <div class="verb-table"><p class="muted">{v.ru}, {kindRu(v)}</p>
    <ul class="forms">{v.forms.map((id) => {
      const f = formOf(v, id);
      return <li key={id} class={first === id ? 'on' : ''}><button type="button" onClick={() => void play(f)} aria-label={`${formById.get(id)!.ru}: ${bare(f)}, послушать`}><small>{formById.get(id)!.ru}</small><b><Ja m={f} all /></b></button></li>;
    })}</ul></div>;
}

/** Поиск понимает и готовую форму: по のんで найдётся 飲む. */
export function VerbList({ q }: { q: string }) {
  const { p } = useStore();
  const [open, setOpen] = useState('');
  const find = plain(q);
  const list = VERBS.filter((v) => !find || plain(v.dict).startsWith(find) || plain(kana(v.dict)).startsWith(find) || plain(v.ru).includes(find) || v.forms.some((f) => { const x = formOf(v, f); return plain(x) === find || plain(kana(x)) === find; }));
  if (!list.length) return <p class="muted">Такого слова в тренажёре нет.</p>;
  return <div class="tips">{list.map((v) => {
    const s = Math.max(0, ...v.forms.map((f) => strength(p.cards[verbCard(v, f)]))), on = open === v.dict || list.length === 1;
    return <details key={v.dict} open={on} onToggle={(e) => { if ((e.target as HTMLDetailsElement).open) setOpen(v.dict); else if (open === v.dict) setOpen(''); }}>
      <summary><b><Ja m={v.dict} /></b><small>{v.ru}{s > 0 ? ', в тренировке' : ''}</small></summary>
      {on && <VerbTable v={v} />}
    </details>;
  })}</div>;
}

export function VerbTrainer({ start, onExit }: { start: (s: Session) => void; onExit: () => void }) {
  const { p } = useStore();
  const open = openForms(p), verbs = openVerbs(p);
  const [pick, setPick] = useState<FormId[]>(open.length ? open.map((t) => t.id) : [FORMS[0].id]);
  const on = FORMS.filter((t) => pick.includes(t.id));
  return <div class="page"><button type="button" class="back" onClick={onExit}><Icon name="back" /> Назад</button>
    <h1>Формы слов</h1>
    <p class="muted">12 заданий вперемешку из выбранных форм. Сначала выбираешь, потом пишешь по памяти. Эти формы потом придут и в общее повторение.</p>
    <div class="tenses">{FORMS.map((t) => {
      const fit = verbs.filter((v) => v.forms.includes(t.id)), done = fit.filter((v) => p.cards[verbCard(v, t.id)]).length, sel = on.includes(t);
      return <button type="button" key={t.id} class={`tense ${sel ? 'sel' : ''}`} aria-pressed={sel} onClick={() => setPick(sel ? pick.filter((x) => x !== t.id) : [...pick, t.id])}>
        <span class="box">{sel && <Icon name="check" size={16} />}</span><span class="t"><b><Ja m={t.ja} /></b><small>{t.ru}{open.includes(t) ? '' : `. Объясняется в теме «${unitById.get(t.unit)!.ru}»`}</small></span><small>{done} из {fit.length}</small></button>;
    })}</div>
    {on.length === 1 && <p class="muted">Одна форма проще, но несколько вперемешку запоминаются лучше.</p>}
    <button type="button" class="btn primary wide" disabled={!on.length} onClick={() => start({ mode: 'verbs', forms: on.map((t) => t.id) })}>Начать</button>
  </div>;
}
