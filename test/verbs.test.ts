import { expect, test } from 'vitest';
import { form } from '../shared/verbs.js';
import { bare, kana } from '../shared/jp.js';
import { course, units } from '../src/lib/course';
import { makeReview, makeRole, makeStory } from '../src/lib/lesson';
import { formOf, FORMS, makeVerbs, openForms, verbBy, verbCard, VERBS, verbTask, VERB_TASKS } from '../src/lib/verbs';
import { explain, marks } from '../src/lib/explain';
import { check } from '../src/lib/text';
import { emptyState, mergeState, validState } from '../shared/merge.js';
import { dueCards } from '../src/lib/srs';
import type { Exercise, FormId, Progress } from '../src/lib/types';

// Выписано вручную, чтобы не проверять код самим собой: ます, て, ない, た, может, давай, если, страдательная, заставить.
const IDS: FormId[] = ['masu', 'te', 'nai', 'ta', 'pot', 'vol', 'ba', 'pass', 'caus'];
const SPOT: [string, string][] = [
  ['書[か]く', 'かきます かいて かかない かいた かける かこう かけば かかれる かかせる'],
  ['行[い]く', 'いきます いって いかない いった いける いこう いけば いかれる いかせる'],
  ['泳[およ]ぐ', 'およぎます およいで およがない およいだ およげる およごう およげば およがれる およがせる'],
  ['話[はな]す', 'はなします はなして はなさない はなした はなせる はなそう はなせば はなされる はなさせる'],
  ['待[ま]つ', 'まちます まって またない まった まてる まとう まてば またれる またせる'],
  ['死[し]ぬ', 'しにます しんで しなない しんだ しねる しのう しねば しなれる しなせる'],
  ['遊[あそ]ぶ', 'あそびます あそんで あそばない あそんだ あそべる あそぼう あそべば あそばれる あそばせる'],
  ['飲[の]む', 'のみます のんで のまない のんだ のめる のもう のめば のまれる のませる'],
  ['買[か]う', 'かいます かって かわない かった かえる かおう かえば かわれる かわせる'],
  ['食[た]べる', 'たべます たべて たべない たべた たべられる たべよう たべれば たべられる たべさせる'],
  ['見[み]る', 'みます みて みない みた みられる みよう みれば みられる みさせる'],
];
test('формы глаголов совпадают с выписанными', () => { for (const [v, want] of SPOT) expect(IDS.map((id) => kana(form(v, 'v', id)!)).join(' '), v).toBe(want); });
test('исключения', () => {
  const f = (v: string, id: FormId) => kana(form(v, 'v', id)!);
  expect(IDS.map((id) => f('する', id)).join(' ')).toBe('します して しない した できる しよう すれば される させる');
  expect(IDS.map((id) => f('来[く]る', id)).join(' ')).toBe('きます きて こない きた こられる こよう くれば こられる こさせる');
  // Похожи на вторую группу, но спрягаются по первой.
  expect(f('帰[かえ]る', 'te')).toBe('かえって'); expect(f('入[はい]る', 'nai')).toBe('はいらない'); expect(f('切[き]る', 'te')).toBe('きって'); expect(f('着[き]る', 'te')).toBe('きて');
  expect(f('ある', 'nai')).toBe('ない');
  expect(kana(form('いい', 'i', 'kunai')!)).toBe('よくない'); expect(kana(form('いい', 'i', 'katta')!)).toBe('よかった'); expect(kana(form('高[たか]い', 'i', 'kute')!)).toBe('たかくて');
});
test('группы глаголов курса верны', () => {
  // Глаголы на いる и える, которые спрягаются по первой группе.
  const ONE = new Set('帰る 入る 走る 知る 切る 要る 滑る しゃべる 喋る 減る 散る 焦る'.split(' '));
  for (const v of VERBS) if (v.k === 'v') {
    const k = kana(v.dict), d = v.dict.replace(/\[[^\]]*\]/g, '');
    if (/する$/.test(k) || d === '来る') continue;
    if (!/[いきぎしじちにひびみりえけげせぜてでねへべめれ]る$/.test(k)) expect(v.g, d).toBe(1); else expect(v.g, d).toBe(ONE.has(d) ? 1 : 2);
  }
});

const passed = (): Progress => { const p = emptyState() as Progress; for (const u of units) p.skipped[u.id] = 1; return p; };
const sane = (e: Exercise) => {
  if (e.t !== 'gap') throw new Error(e.t);
  expect(e.options, e.text).toContain(e.answer); expect(new Set(e.options).size).toBe(e.options.length); expect(e.options.length, JSON.stringify(e)).toBeGreaterThanOrEqual(3);
  expect(e.options.filter((o) => check(o, [e.answer], true).ok), `${e.text} ${e.options}`).toEqual([e.answer]);
};
test('тренажёр: формы вперемешку, один верный вариант', () => {
  for (const v of VERBS) for (const id of v.forms) for (let i = 0; i < 4; i++) sane(verbTask(v, id, false));
  const p = passed(), all = openForms(p).map((t) => t.id); expect(all.length).toBe(FORMS.length);
  const first = makeVerbs(p, all); expect(first.length).toBe(VERB_TASKS); first.forEach(sane);
  for (const v of VERBS) for (const t of v.forms) p.cards[verbCard(v, t)] = { due: 0, s: 3, d: 5, r: 1, l: 0, st: 2, lr: 1 };
  const l = makeVerbs(p, all); expect(l.length).toBe(VERB_TASKS);
  expect(new Set(l.map((e) => (e.t === 'gap' ? e.verb!.form : ''))).size).toBeGreaterThan(2);
  // Тренажёр открыт всегда: у новичка он берёт первые слова курса, причём в любой форме.
  for (const t of FORMS) { const x = makeVerbs(emptyState() as Progress, [t.id]); expect(x.length, t.id).toBeGreaterThanOrEqual(6); x.forEach(sane); }
});

const why = (g: string, r: string) => explain(g, r)?.text ?? '';
test('объяснения ошибок', () => {
  expect(why('でんしゃをのります', '電車[でんしゃ] に 乗[の]ります')).toMatch(/乗る.*に/);
  expect(why('ねこをすきです', '猫[ねこ] が 好[す]き です')).toMatch(/отмечает が/);
  expect(why('カフェにべんきょうします', 'カフェ で 勉強[べんきょう]します')).toMatch(/Место, где происходит действие/);
  expect(why('わたしのもがくせいです', '私[わたし] も 学生[がくせい] です')).toMatch(/の/);
  expect(why('たべって', '食[た]べて')).toMatch(/вторая группа/);
  expect(why('おばさん は やさしい です', 'おばあさん は 優[やさ]しい です')).toMatch(/долг/i);
  expect(why('かき', 'かぎ')).toMatch(/чёрточк/);
  expect(why('きて', '切[き]って')).not.toBe('');
});
test('объяснение молчит, когда причина неясна', () => {
  expect(explain('はい', 'トイレ は どこ です か？')).toBeNull();
  expect(explain('', 'おはよう ございます')).toBeNull();
});
test('разбор по словам отмечает только неверные', () => {
  expect(marks('でんしゃをのります', '電車[でんしゃ] に 乗[の]ります')!.filter((m) => !m.ok).map((m) => m.w)).toEqual(['に']);
  expect(marks('xxx', 'おはよう ございます')).toBeNull();
});
test('верные ответы никогда не получают объяснение и принимаются', () => {
  for (const u of units) for (const p of u.phrases) for (const a of p.ja) { expect(explain(a, a), a).toBeNull(); expect(check(kana(a), p.ja).ok, a).toBe(true); expect(check(bare(a), p.ja).ok, a).toBe(true); }
});
test('мягкая проверка: вежливость, けど и が, порядок слов', () => {
  const ok = (g: string, a: string) => check(g, [a]).ok;
  expect(ok('すみませんけど、えきはどこですか', 'すみません が、 駅[えき] は どこ です か？')).toBe(true);
  expect(ok('がくせいじゃありません', '学生[がくせい] じゃ ないです')).toBe(true);
  expect(ok('えきはどこですか', 'トイレ は どこ です か？')).toBe(false);
  expect(check('に', ['を'], true).ok).toBe(false);
});

test('истории: порядок, вопросы, перевод каждого слова', () => {
  const chapters = course.stories.filter((s) => !s.packs), tales = course.stories.filter((s) => s.packs); expect(chapters.length).toBe(10);
  for (const l of [chapters, tales]) { const order = l.map((s) => s.after); expect([...order].sort()).toEqual(order); }
  for (const s of course.stories) { expect(s.lines.length).toBeGreaterThan(10); expect(makeStory(s).length).toBe(4); for (const q of s.quiz) expect(new Set(q.options).size).toBe(3); for (const [k, v] of Object.entries(s.dict)) expect(v[0], `${s.id} ${k}`).toBeTruthy(); }
});
test('роль: три круга, роль есть в диалоге', () => { for (const u of units) { const who = u.dialogue.lines[1].who, r = makeRole(u, who); expect(r.length).toBe(3); expect(u.dialogue.lines.some((l) => l.who === who)).toBe(true); } });

test('свои слова: слияние, удаление, повторение', () => {
  const a = emptyState() as Progress, b = emptyState() as Progress, card = { due: 0, s: 1, d: 5, r: 1, l: 0, st: 2, lr: 1 };
  a.own['m:1'] = { ja: '鍵[かぎ]', ru: 'ключ', t: 1 }; a.cards['m:1'] = card;
  b.own['m:1'] = { ja: '', ru: '', t: 2, del: true }; b.own['m:2'] = { ja: '風呂敷[ふろしき]', ru: 'платок для свёртков', t: 1 };
  const x = mergeState(a, b), y = mergeState(b, a); expect(x).toEqual(y); expect(x.own['m:1'].del).toBe(true); expect(Object.keys(x.own).length).toBe(2);
  expect(dueCards(a)).toEqual(['m:1']); expect(dueCards(x)).toEqual([]); // карточка вернулась с другого устройства, а слова уже нет
  for (let i = 0; i < 60; i++) for (const s of [0, 2, 5, 30]) {
    a.own['m:1'].ctx = '鍵[かぎ] は どこ です か？'; a.cards['m:1'] = { ...card, s };
    const [e] = makeReview(['m:1'], a); expect(e.card).toBe('m:1');
    if (e.t === 'choice') { expect(e.options).toContain(e.answer); expect(e.options.length).toBe(4); } if (e.t === 'gap') expect(e.text).toContain('___ は どこ');
  }
  expect(validState({ ...emptyState(), own: { z: { ja: 'x'.repeat(500), ru: '', t: 1 } } })).toBe(false); expect(validState({ ...emptyState(), own: { z: 5 } } as never)).toBe(false);
});
test('карточки форм попадают в повторение, чужие не ломают его', () => {
  const p = passed(), v = verbBy.get('食べる')!; expect(kana(formOf(v, 'te'))).toBe('たべて');
  expect(makeReview(['v:食べる:te'], p).length).toBe(1); expect(makeReview(['v:нет:te', 'v:食べる:zzz', 'm:нет'], p)).toEqual([]);
});
