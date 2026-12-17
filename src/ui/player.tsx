import { Fragment } from 'preact';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { fx, preload, silence, stopAudio } from '../lib/audio';
import { lessonCards, lessonId, makeKana, makeLesson, makePack, makeReview, makeRole, makeSpeaking, makeStageTest, makeStory, makeTalk, partId, partWords, rowId, shuffle, signCard, speedItems, storyId } from '../lib/lesson';
import { makeVerbs, type Verb, verbBy } from '../lib/verbs';
import { explain, marks } from '../lib/explain';
import { known, rate } from '../lib/srs';
import { course, kanjiBy, stageOf, unitById, unitIndex, units, wordById } from '../lib/course';
import { bare, typed } from '../lib/text';
import { addDay, dayKey, dayStats, getProgress, nextLesson, nextPart, rowDone, skipUnits, storyRead, streak, takeFresh, unitDone, update, useStore } from '../lib/store';
import { boxes, buy, fixQuests, GOLD_GIFT, km, quests, records, settle, trip, week, weekPart, wish } from '../lib/game';
import { canRecognize, canRecord } from '../lib/speech';
import type { Card, DayStats, Exercise, FormId, KanaRow, LessonKind, Pack, Stage, Story, Talk, Unit } from '../lib/types';
import { Cat, Chest, Fish, Heart, Icon, Tile } from './art';
import { days, Dialog, plural, Say, TipBody, toast, wordsN } from './common';
import { Bar, BoxDialog, Confetti, Count, gift, grainsN, Moti, newStops, Postcard, QuestRow, Week } from './game';
import * as X from './exercises';
import { KanjiCard, KanjiIntro, SignIntro, Write } from './ink';
import { FuriButton, Ja, Text } from './ja';
import { Role } from './role';
import { TalkView } from './talk';
import { VerbTable } from './verbs';

export type Session =
  | { mode: 'lesson'; unit: Unit; kind: LessonKind }
  | { mode: 'review'; ids: string[] }
  | { mode: 'speaking' }
  | { mode: 'speed' }
  | { mode: 'verbs'; forms: FormId[] }
  | { mode: 'kana'; row: KanaRow }
  | { mode: 'story'; story: Story }
  | { mode: 'role'; unit: Unit; who: string }
  | { mode: 'pack'; pack: Pack; part: number }
  | { mode: 'talk'; talk: Talk }
  | { mode: 'test'; stage: Stage };

const TEST_ERRORS = 4;
const HEARTS = 3; // сколько сердечек останется к концу урока, столько рыбок в награду

function make(s: Session): Exercise[] {
  const p = getProgress();
  let list: Exercise[] = [];
  if (s.mode === 'lesson') list = makeLesson(s.unit, s.kind);
  if (s.mode === 'review') list = makeReview(s.ids, p);
  if (s.mode === 'test') list = makeStageTest(s.stage);
  if (s.mode === 'pack') list = makePack(s.pack, s.part);
  if (s.mode === 'kana') list = makeKana(s.row);
  if (!p.settings.write) list = list.filter((e) => e.t !== 'write');
  if (s.mode === 'talk') return makeTalk(s.talk);
  if (s.mode === 'verbs') return makeVerbs(p, s.forms);
  if (s.mode === 'story') return makeStory(s.story);
  if (s.mode === 'role') return makeRole(s.unit, s.who);
  if (s.mode === 'speaking') return makeSpeaking(p);
  if (s.mode === 'speed') {
    const pool = Object.keys(p.cards).flatMap((id) => wordById.get(id) ?? []);
    return [{ key: 'speed', t: 'speed', items: speedItems(pool.length >= 8 ? pool : units[0].words.map((word) => ({ word, place: units[0] }))) }];
  }
  return p.settings.speak && (canRecognize() || canRecord()) ? list : list.filter((e) => e.t !== 'speak');
}

/** Какие записи понадобятся заданию: грузим их заранее, чтобы звук не опаздывал. */
function soundsOf(e: Exercise): string[] {
  switch (e.t) {
    case 'choice': case 'build': case 'gap': return [e.say];
    case 'write': return [e.say];
    case 'kanji': return [e.kanji.words[0].ja];
    case 'sign': return [e.sign.k];
    case 'intro': return [e.word.ja[0], ...(e.word.ex ? [e.word.ex.ja] : [])];
    case 'speak': return [e.ja];
    case 'type': case 'dictation': return [e.answers[0]];
    default: return [];
  }
}

type End = { xp: number; right: number; total: number; ms: number; fresh: number; passed?: boolean; grains: number; combo: number; from: number; first: boolean; healed: boolean; got: ReturnType<typeof settle>; moved: string[]; record: string };

/** Под каким именем занятие записано в пройденных. Если оно там уже есть, это повтор. */
const idOf = (s: Session) => s.mode === 'lesson' ? lessonId(s.unit, s.kind) : s.mode === 'pack' ? partId(s.pack, s.part) : s.mode === 'story' ? storyId(s.story) : s.mode === 'talk' ? s.talk.id : s.mode === 'kana' ? rowId(s.row) : null;
/** Одно задание занятия наугад становится золотым. В повторах его нет, чтобы не гонять лёгкий урок ради рыбок. */
function pickGold(s: Session, list: Exercise[]): string {
  const id = idOf(s);
  if (!['lesson', 'pack', 'review', 'verbs'].includes(s.mode) || (id && getProgress().lessons[id])) return '';
  return shuffle(list.slice(2).filter((e) => ['choice', 'type', 'dictation', 'build', 'gap', 'reply', 'quiz'].includes(e.t)))[0]?.key ?? '';
}

export function SessionView({ session, onExit, onNext }: { session: Session; onExit: () => void; onNext: (s: Session) => void }) {
  const { p } = useStore();
  const [queue, setQueue] = useState<Exercise[]>(() => make(session));
  const [gold] = useState(() => pickGold(session, queue));
  const [at, setAt] = useState(0);
  const [fb, setFb] = useState<X.Result | null>(null);
  const [ask, setAsk] = useState(false);
  const [combo, setCombo] = useState(0);
  const [lives, setLives] = useState(HEARTS);
  const [end, setEnd] = useState<End | null>(null);
  const [rule, setRule] = useState<string | null>(null);
  const scroll = useRef<HTMLDivElement>(null);
  const stat = useRef({ right: 0, total: 0, misses: {} as Record<string, number>, seen: new Set<string>(), known: new Set<string>(), ms: 0, mark: Date.now(), spoken: 0, speed: 0, combo: 0, best: 0, gold: 0 });
  const ex = queue[at];
  const test = session.mode === 'test';
  const useHearts = (session.mode === 'lesson' || session.mode === 'pack') && p.settings.hearts;
  const errors = stat.current.total - stat.current.right;

  useEffect(() => {
    preload(queue.slice(at, at + 4).flatMap(soundsOf));
    scroll.current?.scrollTo(0, 0);
  }, [at]);

  const finishTest = (stage: Stage) => {
    const s = stat.current, passed = s.total - s.right <= TEST_ERRORS;
    if (passed) skipUnits(units.slice(0, unitIndex.get(stage.units.at(-1)!.id)! + 1));
    close({ xp: passed ? 50 : 5, grains: passed ? 10 : 1 }, {}, { fresh: 0, passed });
  };

  /** Общий конец любого занятия: записать день, раздать рыбок, запомнить, что сдвинулось. */
  const close = (gain: { xp: number; grains: number }, day: Partial<DayStats>, rest: { fresh: number; passed?: boolean }) => {
    const s = stat.current, today = dayKey(), before = getProgress(), from = km(before), was = dayStats(before, today);
    fixQuests();
    const had = quests(getProgress(), today);
    // Пять верных подряд дают ещё километр, десять ещё два.
    const xp = gain.xp + Math.floor(s.best / 5);
    gain.grains += s.gold;
    const old = records(before, today), chain = records(before).combo;
    const record = old.day > 0 && was.xp <= old.day && was.xp + xp > old.day ? `Рекорд дня: ${was.xp + xp} км` : chain >= 5 && s.best > chain ? `Рекорд: ${s.best} верных подряд` : '';
    addDay({ ms: s.ms, ...day, ...gain, xp, combo: s.best });
    const got = settle();
    const moved = quests(getProgress(), today).filter((q) => q.have !== had.find((x) => x.id === q.id)?.have).map((q) => q.id);
    setEnd({ ...rest, ...gain, xp, right: s.right, total: s.total, ms: s.ms, combo: s.best, from, got, moved, record, first: was.lessons + was.reviews === 0 && streak(getProgress()).today, healed: !!streak(before).rescue && !streak(getProgress()).rescue });
  };

  const finish = () => {
    stopAudio();
    if (getProgress().settings.sounds) fx.done();
    if (session.mode === 'test') return finishTest(session.stage);
    const s = stat.current, now = Date.now(), pr = getProgress();
    const acc = s.total ? s.right / s.total : 1;
    const perfect = s.total > 4 && s.right === s.total;
    const isPart = session.mode === 'pack', isKana = session.mode === 'kana', isLesson = session.mode === 'lesson' || isPart || isKana, isReview = session.mode === 'review';

    const intro = session.mode === 'lesson' ? lessonCards(session.unit, session.kind) : session.mode === 'pack' ? partWords(session.pack, session.part).map((w) => w.id) : session.mode === 'kana' ? session.row.signs.map(signCard) : [];
    const cards: Record<string, Card> = { ...pr.cards };
    let fresh = 0, checks = 0;
    for (const id of new Set([...intro, ...s.seen])) {
      const c = cards[id], miss = s.misses[id] ?? 0;
      if (!c && !intro.includes(id) && session.mode !== 'verbs') continue;
      // «Уже знаю»: в урок слово не попало, но через несколько дней проверим.
      if (s.known.has(id)) { if (!c) cards[id] = known(checks++, now); continue; }
      if (!c) fresh++;
      // Верный ответ раньше срока расписание не меняет: иначе зубрёжка раздувает интервалы.
      if (c && !miss && c.due > now) continue;
      cards[id] = rate(c, miss, now);
    }
    const id = idOf(session);
    // Пройденное повторять можно сколько угодно, но новое приносит больше: иначе выгодно гонять один лёгкий урок.
    const old = id ? pr.lessons[id] : undefined;
    const full = isLesson ? 10 + (acc >= 0.9 ? 5 : 0) + (perfect ? 5 : 0)
      : isReview ? Math.max(5, session.ids.length)
        : session.mode === 'speed' ? Math.ceil(s.speed / 2)
          : session.mode === 'verbs' ? Math.max(3, s.right)
            : session.mode === 'story' ? 10 + s.right * 2
              : session.mode === 'talk' ? 15
                : session.mode === 'role' ? 5 + s.spoken : s.spoken;
    const xp = old ? Math.ceil(full / 2) : full;
    const grains = old ? 1 : isLesson ? 2 + (pr.settings.hearts ? lives : HEARTS) : session.mode === 'story' || session.mode === 'talk' ? 4 : session.mode === 'speed' ? 2 : 3;
    // История, роль и формы тоже занятие: день засчитывается в серию.
    const other = session.mode === 'story' ? { lessons: 1 } : session.mode === 'verbs' || session.mode === 'role' || session.mode === 'talk' ? { reviews: s.total || 3 } : {};

    if (id) {
      update({ cards, lessons: { ...pr.lessons, [id]: { n: (old?.n ?? 0) + 1, best: Math.max(old?.best ?? 0, Math.round(acc * 100)), t: old?.t ?? now } } });
    } else update({ cards });
    close({ xp, grains }, {
      speak: s.spoken, words: isLesson ? intro.filter((w) => !pr.cards[w] && w.startsWith('w:')).length : 0,
      ...(isLesson ? { lessons: 1, perfect: perfect ? 1 : 0 } : {}), ...(isReview ? { reviews: session.ids.length } : {}), ...(isKana || (session.mode === 'lesson' && session.kind === 'kanji') ? { kanji: 1 } : {}),
      ...(session.mode === 'story' ? { read: 1 } : {}), ...(session.mode === 'verbs' ? { verbs: 1 } : {}), ...other,
    }, { fresh });
  };

  const quick = useRef(0), nextRef = useRef(() => {});
  const next = () => {
    clearTimeout(quick.current); quick.current = 0;
    stopAudio();
    setFb(null);
    stat.current.mark = Date.now();
    if (at + 1 >= queue.length || (test && errors > TEST_ERRORS)) finish();
    else setAt(at + 1);
  };

  nextRef.current = next;

  const onMiss = () => {
    // Ошибка возвращается позже: вспомнить через несколько минут полезнее, чем сразу.
    const n = Number(ex.key.split('~')[1] ?? 0) + 1;
    let q = queue;
    if (n <= 2) {
      const copy = { ...ex, key: `${ex.key.split('~')[0]}~${n}`, again: true } as Exercise;
      if ('options' in copy) copy.options = shuffle(copy.options);
      q = [...queue, copy];
    }
    if (useHearts && !ex.again) setLives(Math.max(0, lives - 1));
    setQueue(q);
  };

  const submit = (r: X.Result) => {
    if (fb) return;
    const s = stat.current;
    // Если отложить телефон, простой не засчитается как занятие.
    const cap = ex.t === 'read' || ex.t === 'talk' ? 900000 : ex.t === 'role' ? 300000 : ex.t === 'story' || ex.t === 'tip' ? 180000 : ex.t === 'write' ? 90000 : ex.t === 'speed' ? 65000 : 45000;
    s.ms += Math.min(cap, Date.now() - s.mark);
    if (r.score !== undefined) s.speed = r.score;
    if (ex.t === 'speak' && !r.silent) s.spoken++;
    s.spoken += r.spoken ?? 0;
    if (r.known && ex.t === 'intro') {
      s.known.add(ex.word.id);
      setQueue(queue.filter((e, i) => i <= at || e.card !== ex.word.id));
    }
    if (r.silent) return next();
    if (ex.t !== 'speak') {
      if (!ex.again) { s.total++; if (r.ok) s.right++; }
      if (ex.card) { s.seen.add(ex.card); if (!r.ok) s.misses[ex.card] = (s.misses[ex.card] ?? 0) + 1; }
      if (!r.ok && !test) onMiss();
    }
    // Цепочка считается по первым ответам: повтор ошибки её не продолжает, но и не рвёт.
    if (ex.t !== 'speak' && !ex.again) { s.combo = r.ok ? s.combo + 1 : 0; s.best = Math.max(s.best, s.combo); setCombo(s.combo); }
    const golden = r.ok && ex.key === gold;
    if (golden) s.gold = GOLD_GIFT;
    if (getProgress().settings.sounds) { if (golden) fx.coin(); else if (r.ok) fx.right(s.combo); else fx.wrong(); }
    if (!r.ok && navigator.userActivation?.hasBeenActive) navigator.vibrate?.(60);
    setFb(r);
    if (r.ok && getProgress().settings.quick && !r.note) {
      // Даём дочитать перевод и дослушать фразу.
      const id = quick.current = window.setTimeout(async () => {
        await Promise.race([silence(), new Promise((done) => setTimeout(done, 6000))]);
        if (quick.current === id && !document.querySelector('dialog[open]')) nextRef.current();
      }, r.ru ? 1300 : 850);
    }
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (document.querySelector('dialog[open]')) return;
      const typing = (e.target as HTMLElement).matches?.('input,textarea');
      if (e.key === 'Enter') {
        const b = document.querySelector<HTMLButtonElement>('.sheet .btn') ?? document.querySelector<HTMLButtonElement>('.foot [data-enter]');
        if (b && !b.disabled) { e.preventDefault(); b.click(); }
      } else if (/^[1-4]$/.test(e.key) && !typing) document.querySelector<HTMLButtonElement>(`.session .option[data-key="${e.key}"]`)?.click();
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  });
  useEffect(() => () => { clearTimeout(quick.current); quick.current = 0; stopAudio(); }, []);

  if (end) return <EndView session={session} end={end} onExit={onExit} onNext={onNext} />;
  if (!ex) return <div class="session"><div class="scroll"><div class="body center"><Cat /><p>Здесь пока нечего тренировать. Сначала пройди пару уроков.</p></div></div><div class="foot"><button type="button" class="btn primary wide" onClick={onExit}>Назад</button></div></div>;

  const skipSpeak = () => {
    const rest = queue.slice(at + 1).filter((e) => e.t !== 'speak');
    stopAudio();
    stat.current.mark = Date.now();
    if (!rest.length) return session.mode === 'speaking' && !stat.current.spoken ? onExit() : finish();
    setQueue([...queue.slice(0, at + 1), ...rest]);
    setAt(at + 1);
  };
  const view = () => {
    const c = { locked: !!fb, submit };
    switch (ex.t) {
      case 'intro': return <X.Intro ex={ex} {...c} />;
      case 'kanji': return <KanjiIntro ex={ex} {...c} />;
      case 'sign': return <SignIntro ex={ex} {...c} />;
      case 'write': return <Write ex={ex} {...c} />;
      case 'tip': return <X.Tip ex={ex} {...c} />;
      case 'choice': return <X.Choice ex={ex} {...c} />;
      case 'match': return <X.Match ex={ex} {...c} />;
      case 'type': return <X.TypeIt ex={ex} {...c} />;
      case 'dictation': return <X.Dictation ex={ex} {...c} />;
      case 'build': return <X.Build ex={ex} {...c} />;
      case 'gap': return <X.Gap ex={ex} {...c} />;
      case 'speak': return <X.Speak ex={ex} {...c} skipAll={skipSpeak} />;
      case 'story': return <X.Story ex={ex} {...c} />;
      case 'read': return <X.Read ex={ex} {...c} />;
      case 'role': return <Role ex={ex} {...c} />;
      case 'talk': return <TalkView ex={ex} {...c} />;
      case 'quiz': return <X.Quiz ex={ex} {...c} />;
      case 'reply': return <X.Reply ex={ex} {...c} />;
      case 'speed': return <X.Speed ex={ex} {...c} />;
    }
  };

  // Разбор ошибки: что именно не совпало, почему и где об этом прочитать.
  const found = fb && !fb.ok && fb.given && fb.answer && typed(fb.given) ? explain(fb.given, fb.answer) : null;
  const diff = fb && !fb.ok && fb.given && fb.answer ? marks(fb.given, fb.answer) : null;
  const form = ex.t === 'gap' ? ex.verb : undefined, verb: Verb | undefined = form && verbBy.get(bare(form.dict));
  const sign = ex.card?.startsWith('k:') ? kanjiBy.get(ex.card.slice(2))?.kanji : undefined;
  const why = fb?.why ?? found?.text;
  // В грамматическом задании правило своё, иначе показываем только уже пройденную тему.
  const met = (u?: string) => (u && (p.skipped[u] || p.lessons[`${u}:grammar`] || (session.mode === 'lesson' && session.unit.id === u)) ? u : undefined);
  const ruleUnit = test ? undefined : ex.card?.startsWith('g:') ? ex.card.slice(2) : met(found?.unit);

  return <div class="session">
    <header class="session-top">
      <button type="button" class="icon-btn" aria-label="Выйти из урока" onClick={() => (stat.current.total || stat.current.spoken ? setAsk(true) : onExit())}><Icon name="close" /></button>
      <div class="bar" role="progressbar" aria-label="Прогресс урока" aria-valuenow={at} aria-valuemin={0} aria-valuemax={queue.length}><i style={{ width: `${(at / queue.length) * 100}%` }} /></div>
      <FuriButton />
      {combo >= 3 && <span class="combo" key={combo} aria-label={`Верных подряд: ${combo}`}>×{combo}</span>}
      {useHearts && <span class="hearts" aria-label={`Сердечек: ${lives}`}>{[0, 1, 2].map((i) => <Heart key={i} full={i < lives} />)}</span>}
      {test && <span class="hearts">ошибок {errors} из {TEST_ERRORS}</span>}
    </header>
    {fb?.ok && combo > 0 && combo % 5 === 0 && <div class="cheer" key={`c${combo}`} role="status"><b>{combo} подряд!</b></div>}
    <div class={`scroll ${ex.key === gold ? 'golden' : ''}`} ref={scroll}>{ex.key === gold && <p class="golden-tag"><Icon name="star" size={18} /> Золотое задание: +{grainsN(GOLD_GIFT)}</p>}{ex.again && <p class="again">Ещё раз то, где была ошибка</p>}<Fragment key={ex.key}>{view()}</Fragment></div>
    {fb && <div class={`sheet ${fb.ok ? 'ok' : 'bad'}`} role="status"><div class="sheet-in">
      <div class="sheet-text"><b>{fb.title ?? (fb.ok ? fb.note ?? 'Верно!' : 'Правильно так:')}{fb.ok && ex.key === gold && <span class="gain"> +{GOLD_GIFT} <Fish size={18} /></span>}</b>
        {fb.answer && (!fb.ok || fb.note || fb.ru || fb.title) && <p class="ans">{fb.say && <Say text={fb.say} />}<span>{diff ? diff.map((m, i) => (m.ok ? <Ja key={i} m={m.w} all /> : <mark key={i}><Ja m={m.w} all /></mark>)) : <Text m={fb.answer} />}</span></p>}
        {fb.ru && !(verb && !fb.ok) && <p class="small">{fb.ru}</p>}
        {why && <p class="why">{why}</p>}
        {!fb.ok && (verb || sign || ruleUnit) && <button type="button" class="rule-link" onClick={() => setRule(verb ? `v:${bare(verb.dict)}` : sign ? `k:${sign.k}` : ruleUnit!)}>{verb ? 'Все формы этого слова' : sign ? 'Вспомнить иероглиф' : 'Открыть правило'}</button>}</div>
      <button type="button" class={`btn wide ${fb.ok ? 'go' : 'stop'}`} onClick={next}>Дальше</button></div></div>}
    {rule && <Dialog label="Правило" onClose={() => setRule(null)}>
      {rule.startsWith('v:') ? <><h2><Ja m={verbBy.get(rule.slice(2))!.dict} all /></h2><VerbTable v={verbBy.get(rule.slice(2))!} first={form?.form} /></>
        : rule.startsWith('k:') ? <KanjiCard k={kanjiBy.get(rule.slice(2))!.kanji} />
          : <><h2>{unitById.get(rule)!.tip.title}</h2><TipBody body={unitById.get(rule)!.tip.body} /></>}
      <form method="dialog"><button class="btn primary wide">Понятно</button></form></Dialog>}
    {ask && <Dialog label="Выход из урока" onClose={() => setAsk(false)}><h2>Выйти?</h2><p>Этот урок придётся начать сначала. Остальной прогресс сохранён.</p>
      <div class="col"><form method="dialog"><button class="btn primary wide">Остаться</button></form><button type="button" class="btn ghost wide" onClick={onExit}>Выйти</button></div></Dialog>}
  </div>;
}

function EndView({ session, end, onExit, onNext }: { session: Session; end: End; onExit: () => void; onNext: (s: Session) => void }) {
  const { p } = useStore();
  const fresh = useMemo(takeFresh, []);
  const nextRow = session.mode === 'kana' ? course.kana.slice(course.kana.indexOf(session.row) + 1).find((r) => r.set === session.row.set && !rowDone(p, r)) : undefined;
  const [open, setOpen] = useState(false);
  const s = streak(p), w = week(p), want = wish(p), waiting = boxes(p).length;
  const failed = end.passed === false;
  const nx = nextLesson(p, session.mode === 'lesson' ? session : undefined);
  const stops = useMemo(() => newStops(end.from), []), t = trip(km(p)), start = trip(end.from);
  const tasks = quests(p).filter((q) => end.moved.includes(q.id));
  const acc = end.total ? Math.round((end.right / end.total) * 100) : 100;
  const unit = session.mode === 'lesson' ? session.unit : null;
  const whole = unit && session.mode === 'lesson' && session.kind === 'final' && unitDone(p, unit);
  const title = whole ? `Тема «${unit.ru}» собрана` : end.passed ? 'Этап засчитан!' : failed ? 'Пока рано'
    : session.mode === 'story' ? (session.story.packs ? 'Рассказ прочитан' : 'Глава прочитана') : session.mode === 'talk' ? 'Три круга позади'
    : session.mode === 'pack' ? (nextPart(p, session.pack) === undefined ? `Набор «${session.pack.ru}» пройден` : `Часть ${session.part + 1} пройдена`) : session.mode === 'role' ? 'Роль сыграна' : session.mode === 'kana' ? 'Новые знаки твои'
    : session.mode === 'review' ? 'Повторение готово' : session.mode !== 'lesson' ? 'Готово' : acc === 100 ? 'Без ошибок!' : 'Урок пройден';
  const part = session.mode === 'pack' ? nextPart(p, session.pack) : undefined;
  const tale = session.mode === 'pack' && part === undefined ? course.stories.find((x) => x.packs?.includes(session.pack.id) && !storyRead(p, x)) : undefined;
  const onward = !failed && nx && session.mode !== 'test' && session.mode !== 'pack' && session.mode !== 'kana';
  return <div class="session end">{!failed && <Confetti />}<div class="scroll"><div class="body center">
    {whole ? <div class="panel end-panel">{[0, 1, 2, 3, 4, 5, 6].map((i) => <div key={i} class={`tile done ${i === 6 ? 'last' : ''}`} style={{ animationDelay: `${i * 90}ms` }}><Tile stage={course.stages.indexOf(stageOf(unit))} n={unitIndex.get(unit.id)!} /></div>)}</div> : <Moti mood={failed ? 'ok' : 'happy'} size={140} />}
    <h1>{title}</h1>
    {failed && <p>Ошибок больше {TEST_ERRORS}. Начни этап по порядку: знакомые уроки пройдёшь быстро.</p>}
    {end.passed && <p>Все темы этапа открыты. Его слова появятся в повторении в ближайшие две недели, чтобы проверить, что ты их помнишь.</p>}
    <dl class="stats">
      <div><dt>Путь</dt><dd>+<Count to={end.xp} /> км</dd></div>
      <div><dt>Рыбки</dt><dd class="row">+<Count to={end.grains + end.got.reduce((a, g) => a + g.n, 0)} /> <Fish size={20} /></dd></div>
      {end.total > 0 && <div><dt>Точность</dt><dd>{acc}%</dd></div>}
    </dl>
    {end.record && <p class="record"><Icon name="trophy" size={22} /> {end.record}</p>}
    {stops.map((x) => <div class="wide" key={x.id}><p class="center-text"><b>Новая остановка!</b> +10 рыбок</p><Postcard stop={x} /></div>)}
    {end.combo >= 5 && !end.record.includes('подряд') && <p class="small muted">Самая длинная цепочка: {end.combo} {plural(end.combo, 'верный ответ', 'верных ответа', 'верных ответов')} подряд.</p>}
    {(end.first || end.healed) && <section class="block center wide"><h3>{end.healed ? `Серия вернулась: ${days(s.run)}!` : s.rescue ? `Ещё один урок, и серия ${days(s.rescue.run)} вернётся` : `Серия: ${days(s.run)}`}</h3><Week pop /></section>}
    {tasks.length > 0 && <section class="block quests wide">{tasks.map((q) => <QuestRow key={q.id} q={q} />)}</section>}
    {end.got.filter((g) => !tasks.some((q) => q.title === g.text)).map((g) => <div class="award" key={g.text}><span><Icon name="gift" size={30} /></span><div><b>{g.text}</b><small>+{g.n} рыбок</small></div></div>)}
    {end.fresh > 0 && <p>{session.mode === 'verbs' ? `${end.fresh} ${plural(end.fresh, 'новая карточка', 'новые карточки', 'новых карточек')} с формами теперь в повторении.` : session.mode === 'lesson' && session.kind === 'grammar' ? 'Правило теперь будет в повторении.' : session.mode === 'kana' || (session.mode === 'lesson' && session.kind === 'kanji') ? `${end.fresh} ${plural(end.fresh, 'знак', 'знака', 'знаков')} теперь в повторении.` : `${wordsN(end.fresh)} теперь в повторении.`}</p>}
    {want && <section class="block wide">{want.left ? <><b>До вещи «{want.item.ru}» ещё {grainsN(want.left)}</b><Bar value={want.part} /></> : <><b>Накоплено на вещь «{want.item.ru}»!</b><button type="button" class="btn small" onClick={() => { if (buy(want.item)) { fx.coin(); toast(`Теперь это твоё: ${bare(want.item.ja)}`); } }}>Купить за {want.item.cost} <Fish size={16} /></button></>}</section>}
    {w.next && (!t.next || w.left < t.left) ? <section class="block wide"><b class="row"><Chest kind={w.next.kind} size={34} /> Сундук недели: ещё {w.left} км</b><Grow from={weekPart(Math.max(0, w.have - end.xp))} to={w.part} /></section>
      : !stops.length && t.next && <section class="block wide"><b>{t.next.ru}: ещё {t.left} км</b><Grow from={start.part} to={t.part} /></section>}
    {fresh.map((a) => <div class="award" key={a.id}><span>{a.icon}</span><div><b><Text m={a.title} /></b><small>{a.about}. +10 рыбок{gift(a.id)}</small></div></div>)}
  </div></div>
    <div class="foot col">
      {waiting > 0 && <button type="button" class="btn primary wide" onClick={() => setOpen(true)}><Chest kind={boxes(p).at(-1)!.kind} size={30} /> Открыть {waiting === 1 ? 'сундук' : `сундуки: ${waiting}`}</button>}
      {onward && <button type="button" class={`btn wide ${waiting ? '' : 'primary'}`} data-enter onClick={() => onNext({ mode: 'lesson', ...nx })}>Следующий урок</button>}
      {session.mode === 'pack' && part !== undefined && <button type="button" class="btn primary wide" data-enter onClick={() => onNext({ ...session, part })}>Следующая часть</button>}
      {nextRow && <button type="button" class="btn primary wide" data-enter onClick={() => onNext({ mode: 'kana', row: nextRow })}>Дальше: {nextRow.title}</button>}
      {tale && <button type="button" class="btn primary wide" data-enter onClick={() => onNext({ mode: 'story', story: tale })}>Прочитать рассказ с этими словами</button>}
      <button type="button" class={`btn wide ${onward || part !== undefined || tale || nextRow ? 'ghost' : 'primary'}`} onClick={onExit}>{session.mode === 'lesson' || session.mode === 'test' ? 'На главную' : 'Закончить'}</button>
    </div>{open && <BoxDialog onClose={() => setOpen(false)} />}</div>;
}
/** Полоска, которая дорастает до нового места у тебя на глазах. */
function Grow({ from, to }: { from: number; to: number }) {
  const [v, setV] = useState(from);
  useEffect(() => { const t = setTimeout(() => setV(to), 350); return () => clearTimeout(t); }, []);
  return <Bar value={v} />;
}
