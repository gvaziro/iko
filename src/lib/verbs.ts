import { bare, flat, kana } from '../../shared/jp.js';
import { form as make, FORMS as F, wrongForms } from '../../shared/verbs.js';
import { course, type Verb } from './course';
import type { Exercise, FormId, Progress } from './types';

export type { Verb };
export type FormInfo = { id: FormId; ja: string; ru: string; unit: string; kind: 'v' | 'a'; lead: string; tail: string };
export const FORMS = F as FormInfo[];
export const VERBS = course.verbs;
export const verbBy = new Map(VERBS.map((v) => [bare(v.dict), v]));
export const formById = new Map(FORMS.map((t) => [t.id, t]));
export const formOf = (v: Verb, id: FormId): string => make(v.dict, v.k, id)!;
export const verbAudio = () => VERBS.flatMap((v) => v.forms.map((id) => formOf(v, id)));
export const kindRu = (v: Verb) => (v.k === 'i' ? 'прилагательное на い' : v.k === 'na' ? 'прилагательное с な' : ['', 'первая группа', 'вторая группа', 'особый глагол', 'особый глагол'][v.g ?? 1]);

// ——— тренажёр ———
export const verbCard = (v: Verb, id: FormId) => `v:${bare(v.dict)}:${id}`;
const reached = (p: Progress, unit: string, kind: string) => !!p.skipped[unit] || !!p.lessons[`${unit}:${kind}`];
export const openForms = (p: Progress) => FORMS.filter((t) => reached(p, t.unit, 'grammar'));
/** Слова из пройденных тем. Пока их мало, добавляем первые по курсу: тренажёр открыт всегда. */
export const openVerbs = (p: Progress) => {
  const met = VERBS.filter((v) => reached(p, v.unit, 'words2')), few = (verb: boolean) => met.filter((v) => (v.k === 'v') === verb).length < 6;
  return [...new Set([...met, ...(few(true) ? VERBS.filter((v) => v.k === 'v').slice(0, 14) : []), ...(few(false) ? VERBS.filter((v) => v.k !== 'v').slice(0, 10) : [])])];
};

const mix = <X,>(a: readonly X[]) => { const r = [...a]; for (let i = r.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [r[i], r[j]] = [r[j], r[i]]; } return r; };
let seq = 0;

export function verbTask(v: Verb, id: FormId, typed: boolean): Exercise {
  const t = formById.get(id)!, answer = formOf(v, id);
  // Отвлекают типичные ошибки (спряжение по чужой группе) и другие формы того же слова.
  const pool = [...mix(wrongForms(v.dict, v.k, id)).slice(0, 2), ...mix(v.forms.filter((x) => x !== id).map((x) => formOf(v, x)))];
  const used = new Set([flat(kana(answer))]), options = [answer];
  for (const o of pool) { const k = flat(kana(o)); if (options.length < 4 && !used.has(k)) { used.add(k); options.push(o); } }
  return { key: `v${++seq}`, card: verbCard(v, id), t: 'gap', label: 'Выбери форму', text: `${t.lead}___${t.tail}`, ru: '', options: mix(options), answer, typed, say: answer, verb: { dict: v.dict, form: id } };
}

export const VERB_TASKS = 12;
const FRESH = 4;
/** Формы идут вперемешку: так труднее, зато через неделю помнится больше. Новых карточек за раз мало, чтобы не завалить повторение. */
export function makeVerbs(p: Progress, only: FormId[], now = Date.now()): Exercise[] {
  const all = openVerbs(p).flatMap((v) => only.filter((t) => v.forms.includes(t)).map((t) => ({ v, t, c: p.cards[verbCard(v, t)] })));
  const old = all.filter((x) => x.c).sort((a, b) => Number(b.c.due <= now) - Number(a.c.due <= now) || a.c.s - b.c.s);
  const fresh = mix(all.filter((x) => !x.c)).slice(0, Math.max(FRESH, Math.ceil((VERB_TASKS - old.length) / 2)));
  const first = fresh.map((x) => [verbTask(x.v, x.t, false), verbTask(x.v, x.t, true)]);
  const rest = old.slice(0, Math.max(0, VERB_TASKS - first.length * 2)).map((x) => verbTask(x.v, x.t, true));
  // Знакомство в первой половине, письменный ответ во второй: между ними успевают пройти другие слова.
  const half = Math.ceil(rest.length / 2);
  return [...spread([...first.map((x) => x[0]), ...rest.slice(0, half)]), ...spread([...first.map((x) => x[1]), ...rest.slice(half)])].slice(0, VERB_TASKS);
}
function spread(list: Exercise[]): Exercise[] {
  const left = mix(list), out: Exercise[] = [];
  const of = (e?: Exercise) => (e?.t === 'gap' ? e.verb?.form : undefined);
  while (left.length) { const i = left.findIndex((e) => of(e) !== of(out.at(-1))); out.push(...left.splice(Math.max(0, i), 1)); }
  return out;
}
