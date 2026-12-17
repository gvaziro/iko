import { bare, flat, kana, sound, strip, tokens, unbar } from '../../shared/jp.js';
import { wrongForms } from '../../shared/verbs.js';
import { packs, units } from './course';
import { entered, parseForm, toKana } from './text';
import type { Word } from './types';
import { formById, kindRu, VERBS } from './verbs';

/** text: что не так. unit: тема, в которой это правило объясняется. */
export type Why = { text: string; unit?: string };
/** Кусок правильного ответа: w с разметкой, ok: этот кусок был верным. */
export type Mark = { w: string; ok: boolean };

/** Какие знаки правильного ответа есть в ответе ученицы: наибольшая общая подпоследовательность. */
function align(x: string, y: string): number[] {
  const n = x.length, m = y.length, L = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = x[i] === y[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const at = new Array<number>(m).fill(-1);
  for (let i = 0, j = 0; i < n && j < m;) { if (x[i] === y[j] && L[i][j] === L[i + 1][j + 1] + 1) at[j++] = i++; else if (L[i + 1][j] >= L[i][j + 1]) i++; else j++; }
  return at;
}
type Part = { m: string; k: string; ok: boolean; from: number; to: number };
/** Раскладываем ответ по словам образца. from и to: где кончилось предыдущее верное слово и началось следующее. */
function lay(given: string, right: string): { x: string; parts: Part[]; same: number } {
  const x = toKana(entered(given), right), list = tokens(right).map((m) => ({ m, k: flat(kana(m)) })), y = list.map((t) => t.k).join('');
  const at = align(x, y), parts: Part[] = [];
  let j = 0;
  for (const t of list) {
    const pos = at.slice(j, j + t.k.length), ok = pos.every((p, i) => p >= 0 && (!i || p === pos[i - 1] + 1));
    parts.push({ ...t, ok, from: ok && t.k ? pos[0] : -1, to: ok && t.k ? pos.at(-1)! + 1 : -1 });
    j += t.k.length;
  }
  return { x, parts, same: at.filter((p) => p >= 0).length };
}
/** Правильный ответ по словам: что было верно, а что нет. null, если сравнивать почти нечего. */
export function marks(given: string, right: string): Mark[] | null {
  const { parts, same } = lay(given, right);
  if (parts.length < 2 || same < 2 || !parts.some((p) => p.ok && p.k)) return null;
  return parts.map((p) => ({ w: p.m, ok: p.ok }));
}

// ——— частицы ———
const PART = new Set(['は', 'が', 'を', 'に', 'へ', 'で', 'と', 'も', 'の', 'から', 'まで', 'より', 'や', 'か', 'までに', 'には', 'では']);
const MEAN: Record<string, string> = { は: 'о чём речь', が: 'кто или что', を: 'на что направлено действие', に: 'куда, во сколько, где находится', へ: 'куда', で: 'где происходит действие и чем', と: 'с кем или «и»', も: 'тоже', の: 'чей, какой', から: 'откуда, с какого времени', まで: 'докуда, до какого времени', より: 'чем, в сравнении', や: '«и» среди прочего', か: 'вопрос', までに: 'не позже какого срока' };
/** next: что стоит после частицы в правильном ответе. Первое подходящее правило и показываем. */
const RULES: { r: string; g?: string[]; next?: RegExp; prev?: RegExp; text: string; unit?: string }[] = [
  { r: 'が', next: /^(好き|嫌い|上手|下手|得意|苦手|ほしい|欲しい)/, text: 'То, что нравится, получается или нужно, отмечает が: 猫が好き, 車がほしい.', unit: 'u08' },
  { r: 'が', next: /^(わか|分か|でき|見え|聞こえ)/, text: 'С わかる, できる, 見える и 聞こえる предмет отмечает が, а не を.', unit: 'u20' },
  { r: 'が', next: /^(ある|あり|あっ|いる|い[またて])/, text: 'О том, что где-то есть, говорят с が: トイレがあります.', unit: 'u06' },
  { r: 'が', next: /^(痛|いた)/, text: 'О боли говорят с が: 頭が痛い.', unit: 'u27' },
  { r: 'に', next: /^(乗|会)/, text: 'Глаголы 乗る (садиться) и 会う (встречаться) требуют に: 電車に乗る, 友だちに会う.', unit: 'u09' },
  { r: 'に', next: /^(ある|あり|いる|い[まなたて]|住)/, text: 'Место, где что-то находится или где живут, отмечает に. Частица で нужна там, где что-то делают.', unit: 'u06' },
  { r: 'に', next: /^(なる|なり|なっ|なら)/, text: 'Превращение: существительное + に なる.', unit: 'u15' },
  { r: 'に', g: ['で'], prev: /(時|分|日|月|年|曜日)$/, text: 'Время по часам и датам отмечает に: 九時に.', unit: 'u04' },
  { r: 'を', next: /^(降|出|渡|通|曲が|歩)/, text: 'Место, из которого выходят или по которому идут, отмечает を: 電車を降りる, 道を渡る.', unit: 'u10' },
  { r: 'で', g: ['に', 'へ'], text: 'Место, где происходит действие, отмечает で. Частица に нужна для «находиться» и «куда».', unit: 'u05' },
  { r: 'に', g: ['を', 'で'], text: 'Здесь нужно に: куда, кому или во сколько.', unit: 'u05' },
  { r: 'を', g: ['が', 'は', 'に', 'で'], text: 'То, на что направлено действие, отмечает を.', unit: 'u05' },
  { r: 'の', text: 'Два существительных соединяет の: сначала «чей» или «какой», потом главное слово.', unit: 'u01' },
  { r: 'も', text: '«Тоже» это も, и она встаёт на место は, が или を.', unit: 'u01' },
  { r: 'は', g: ['が'], text: 'Тему, о которой уже идёт речь, отмечает は. Частица が вводит новое: кто именно.', unit: 'u01' },
  { r: 'が', g: ['は'], text: 'Здесь が: важно, кто именно или что именно.', unit: 'u08' },
];
const KAN = /^[はがをにへでともの]$/;
function particle(g: string, r: string, parts: Part[], i: number): Why {
  const next = strip(bare(parts[i + 1]?.m ?? '')), prev = strip(bare(parts[i - 1]?.m ?? ''));
  const hit = RULES.find((x) => x.r === r && (!x.g || x.g.includes(g)) && (!x.next || x.next.test(next)) && (!x.prev || x.prev.test(prev)));
  if (hit) return { text: hit.text, unit: hit.unit };
  return { text: g ? `Здесь нужна частица ${r} (${MEAN[r] ?? ''}), а не ${g} (${MEAN[g] ?? ''}).` : `Не хватает частицы ${r}: ${MEAN[r] ?? ''}.` };
}

// ——— формы и написание ———
let byKana: Map<string, Word> | null = null;
function wordOf(k: string): Word | undefined {
  if (!byKana) { byKana = new Map(); for (const w of [...units.flatMap((u) => u.words), ...packs.flatMap((p) => p.words)]) for (const m of w.ja) { const x = flat(kana(m)); if (!byKana.has(x)) byKana.set(x, w); } }
  return byKana.get(k);
}
const low = (s: string) => s.normalize('NFD').replace(/[゙゚]/g, '');
const short = (s: string) => { const x = sound(s); let out = ''; for (const c of x) if (!(out && sound(`${out.at(-1)}ー`) === `${out.at(-1)}${c}`)) out += c; return out; };

/** Слово написано не так: чужая форма, чужая группа глагола, потерянная долгота или чёрточки. */
function wordWhy(g: string, r: string, m: string): Why | null {
  if (!g || g === r) return null;
  for (const v of VERBS) for (const id of v.forms) {
    // Форма собрана по правилам чужой группы: 食べって вместо 食べて.
    if (r.startsWith(flat(kana(v.dict)).slice(0, 1)) && wrongForms(v.dict, v.k, id).some((w) => flat(kana(w)) === g) && parseForm(r).some((p) => p.dict === v.dict)) return { text: `${bare(v.dict)} это ${kindRu(v)}, поэтому здесь ${strip(bare(m))}.`, unit: formById.get(id)!.unit };
  }
  const G = parseForm(g), R = parseForm(r);
  for (const a of G) for (const b of R) if (a.dict === b.dict && a.note !== b.note) return { text: `Слово верное, форма другая. ${a.note ? `У тебя: ${a.note}.` : 'У тебя словарная форма.'} Нужно: ${b.note || 'словарная форма'}.` };
  if (unbar(g).replace(/っ/g, '') === unbar(r).replace(/っ/g, '')) return { text: r.includes('っ') ? 'Здесь есть пауза: маленькая っ перед согласным.' : 'Здесь нет паузы っ.' };
  if (short(g) === short(r)) return { text: 'Дело в долготе гласного: долгий звук пишется лишним знаком и меняет слово.' };
  if (low(g) === low(r)) return { text: 'Знаки те же, разница в чёрточках: с ними звук звонкий, без них глухой.' };
  const w = wordOf(g);
  return w ? { text: `${strip(bare(w.ja[0]))} значит «${w.ru.join(', ')}».` } : null;
}

/** Одна самая полезная причина ошибки. Если уверенности нет, возвращает null: ложное объяснение хуже молчания. */
export function explain(given: string, right: string): Why | null {
  const { x, parts, same } = lay(given, right);
  if (!x || !parts.length || x === parts.map((p) => p.k).join('')) return null;
  const total = parts.reduce((a, p) => a + p.k.length, 0);
  if (parts.length === 1) return wordWhy(x, parts[0].k, parts[0].m);
  if (parts.length > 2 && same < total / 3) return null; // совсем другая фраза
  if ([...x].sort().join('') === parts.map((p) => p.k).join('').split('').sort().join('')) return { text: 'Слова верные, но порядок другой: сказуемое стоит в конце, частица сразу после своего слова.' };
  for (let i = 0; i < parts.length; i++) {
    if (parts[i].ok || !parts[i].k) continue;
    let j = i; while (j + 1 < parts.length && !parts[j + 1].ok) j++;
    const from = parts.slice(0, i).findLast((p) => p.ok && p.k)?.to ?? 0, to = parts.slice(j + 1).find((p) => p.ok && p.k)?.from ?? x.length;
    const g = x.slice(from, Math.max(from, to)), one = i === j;
    if (one && PART.has(parts[i].k)) { if (!g || PART.has(g)) return particle(g, parts[i].k, parts, i); }
    else if (one) {
      const w = wordWhy(g, parts[i].k, parts[i].m);
      if (w) return w;
      if (!g) return { text: `Не хватает слова ${strip(bare(parts[i].m))}.` };
    }
    i = j;
  }
  // Лишняя частица между верными словами: 私のは вместо 私は.
  for (let i = 1; i < parts.length; i++) {
    const a = parts[i - 1], b = parts[i];
    if (!a.ok || !b.ok || !a.k || !b.k) continue;
    const g = x.slice(a.to, b.from);
    if (KAN.test(g)) return g === 'の' && /[いたる]$/.test(a.k) ? { text: 'После прилагательного на い и после глагола частица の перед существительным не нужна.', unit: 'u07' } : { text: `Частица ${g} здесь лишняя.` };
  }
  return null;
}
