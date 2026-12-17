import { useEffect, useMemo, useState } from 'preact/hooks';
import { play, fx } from '../lib/audio';
import { course, kanjiBy, packById, packs, stageOf, unitById, unitIndex, units, wordById } from '../lib/course';
import { fixQuests, grains, quests } from '../lib/game';
import { KINDS, lessonId, plain, ruOf, shuffle, VOICES } from '../lib/lesson';
import { canRecognize } from '../lib/speech';
import { kana } from '../../shared/jp.js';
import { dueCards, strength, weakCards } from '../lib/srs';
import { dayKey, dayStats, dueCount, goldIn, isDone, kanaDone, metCount, nextLesson, nextPart, ownWords, packDone, packsNow, rowDone, setSettings, storyRead, streak, talkDone, unitDone, useStore } from '../lib/store';
import type { LessonKind, Pack, Progress, SoundSet, Stage, Story, Unit } from '../lib/types';
import { Cat, Chest, Fish, Flame, Icon, Ring, Tile } from './art';
import { days, Dialog, plural, Say, Strength, TipBody, wordsN } from './common';
import { DialoguePlayer } from './exercises';
import { BoxCall, BoxDialog, Goals, grainsN, StreakDialog, TalkingCat } from './game';
import { Ja } from './ja';
import { Auth, Swatches } from './me';
import { OwnWords } from './own';
import { Packs, PackView, PackWord } from './packs';
import { KanaCheck, KanaPage, KanjiList, Placement, placeText, startFrom } from './signs';
import { Talks } from './talk';
import { VerbList, VerbTrainer } from './verbs';
import type { Session } from './player';

export type Start = (s: Session) => void;
/** sub: что открыто внутри раздела. Оно лежит в истории браузера, поэтому работает и кнопка «назад» на телефоне. */
export type Go = (tab: string, sub?: string) => void;
const REVIEW_SIZE = 20;
const reviewSession = (p: Progress): Session => ({ mode: 'review', ids: dueCards(p).slice(0, REVIEW_SIZE) });

/** Что запустить, если нажать на задание дня. */
function questSession(p: Progress, id: string): Session | null {
  const nx = nextLesson(p), set = packsNow(p, 1)[0];
  if (id === 'reviews20') return dueCount(p) >= 5 ? reviewSession(p) : { mode: 'review', ids: weakCards(p, REVIEW_SIZE) };
  if (id === 'speak5') return { mode: 'speaking' };
  if (id === 'read1') return { mode: 'story', story: course.stories.find((s) => !storyRead(p, s) && unitDone(p, unitById.get(s.after)!)) ?? course.stories.find((s) => !storyRead(p, s)) ?? course.stories[0] };
  if (id === 'words8' && set && nx && nx.kind !== 'words1' && nx.kind !== 'words2') return { mode: 'pack', pack: set, part: nextPart(p, set)! };
  if (id === 'kanji1') {
    const unit = units.slice(nx ? unitIndex.get(nx.unit.id) : 0).find((u) => !isDone(p, u, 'kanji')) ?? units.at(-1)!, row = course.kana.find((r) => !rowDone(p, r));
    return row && !kanaDone(p, row.set) && Object.keys(p.cards).some((x) => x.startsWith('n:')) ? { mode: 'kana', row } : { mode: 'lesson', unit, kind: 'kanji' };
  }
  return nx ? { mode: 'lesson', ...nx } : set ? { mode: 'pack', pack: set, part: nextPart(p, set)! } : null;
}

// ——— Путь ———
let seen: { stage: number; open: string | null } | null = null; // этап и тема, на которых остановились: после урока возвращаемся к ним
export function Home({ start, go }: { start: Start; go: Go }) {
  const { p } = useStore();
  const nx = nextLesson(p);
  const [view, setView] = useState(() => seen ?? { stage: nx ? course.stages.indexOf(stageOf(nx.unit)) : 0, open: nx?.unit.id ?? null });
  const [test, setTest] = useState<Stage | null>(null);
  const [flame, setFlame] = useState(false);
  const [open, setOpen] = useState(false);
  const due = dueCount(p), today = dayStats(p, dayKey()), tasks = quests(p);
  const set = nx ? undefined : packsNow(p, 1)[0], part = set && nextPart(p, set);
  const saved = streak(p).rescue, goalMet = today.ms >= p.settings.goalMin * 60000;
  useEffect(() => fixQuests(), []);
  const show = (v: typeof view) => { seen = v; setView(v); };
  const lesson = (unit: Unit, kind: LessonKind) => { seen = { stage: course.stages.indexOf(stageOf(unit)), open: unit.id }; start({ mode: 'lesson', unit, kind }); };
  const s = course.stages[view.stage], whole = s.units.every((u) => unitDone(p, u));
  const goOn = nx ? () => lesson(nx.unit, nx.kind) : set && part !== undefined ? () => start({ mode: 'pack', pack: set, part }) : () => go('practice');
  const runQuest = (id: string) => { const x = questSession(p, id); if (id === 'verbs1') go('practice', 'verbs'); else if (x) start(x); };

  return <div class="page home">
    <TopBar p={p} onFlame={() => setFlame(true)} go={go} />
    <BoxCall onOpen={() => setOpen(true)} />
    <section class="today" aria-label="План на сегодня">
      <div class="today-text">
        <p class="kicker">{saved ? `${saved.left === 2 ? 'Два урока' : 'Ещё один урок'}, и серия ${days(saved.run)} вернётся` : goalMet ? 'Цель на сегодня есть!' : today.lessons > 0 ? `Сегодня: ${today.lessons} ${plural(today.lessons, 'урок', 'урока', 'уроков')}` : nx ? 'Следующий урок' : 'Курс пройден!'}</p>
        <h1>{nx ? <><Ja m={nx.unit.title} /><small>{KINDS.find((k) => k.kind === nx.kind)!.title}. {nx.unit.ru}</small></> : set ? <>{set.ru}<small>Набор слов, часть {(part ?? 0) + 1}</small></> : 'Всё выучено'}</h1>
        <div class="row wrap">
          <button type="button" class="btn cta" onClick={goOn}>{today.lessons > 0 ? 'Продолжить' : 'Начать'}</button>
          {due > 0 && <button type="button" class="btn onhero" onClick={() => start(reviewSession(p))}>Повторить {due}</button>}
        </div>
      </div>
      <div class="hero-cat"><TalkingCat size={118} mood={today.lessons + today.reviews > 0 ? 'happy' : 'ok'} /><button type="button" class="hanger" aria-label="Гардероб Моти" onClick={() => go('me', 'wardrobe')}><Icon name="shirt" size={20} /></button></div>
    </section>

    <section class="block tasks" aria-label="Задания дня">
      <div class="row between wide"><h2>Задания дня</h2><span class="chest">{tasks.every((q) => q.done) ? <><Icon name="check" size={18} /> Все готовы</> : <>За все три <Chest kind="wood" size={28} /></>}</span></div>
      <div class="task-row">{tasks.map((q) => <button type="button" key={q.id} class={q.done ? 'done' : ''} aria-label={`${q.title}: ${q.have} из ${q.goal}`} onClick={() => runQuest(q.id)}>
        <span class="task-ring"><Ring value={q.have / q.goal} size={54} width={5} /><Icon name={q.done ? 'check' : q.icon} size={22} /></span><b>{q.title}</b><small>{q.have} из {q.goal}</small></button>)}</div>
    </section>
    <Goals go={go} />

    <div class="stages" role="tablist" aria-label="Этапы">{course.stages.map((x, i) => {
      const n = x.units.filter((u) => unitDone(p, u)).length;
      return <button type="button" key={x.id} role="tab" aria-label={`Этап ${i + 1}: ${x.title}`} aria-selected={i === view.stage} onClick={() => show({ stage: i, open: nx && x.units.includes(nx.unit) ? nx.unit.id : null })}><b>Этап {i + 1}</b><small>{x.level}{n > 0 ? ` · ${n === x.units.length ? '✓' : `${n}/${x.units.length}`}` : ''}</small></button>;
    })}</div>
    <section class="stage" aria-label={s.title}>
      <header class="stage-head"><div><h2>{s.title}</h2><p class="muted">{s.goal}</p></div>
        {!whole && <button type="button" class="btn ghost small" onClick={() => setTest(s)}>Уже знаю</button>}</header>
      {s.units.map((u) => <UnitCard key={u.id} u={u} p={p} si={view.stage} here={nx?.unit === u ? nx.kind : undefined} open={view.open === u.id} toggle={() => show({ ...view, open: view.open === u.id ? null : u.id })} lesson={lesson} start={start} go={go} />)}
    </section>

    {test && <Dialog label="Проверка" onClose={() => setTest(null)}><h2>Проверка: {test.title.toLowerCase()}</h2>
      <p>{test.units.length * 3} заданий по всему этапу, можно ошибиться 4 раза. Получится, и этап{course.stages.indexOf(test) > 0 ? ' вместе со всем, что до него,' : ''} будет засчитан.</p>
      <button type="button" class="btn primary wide" onClick={() => start({ mode: 'test', stage: test })}>Проверить себя</button></Dialog>}
    {flame && <StreakDialog onClose={() => setFlame(false)} />}
    {open && <BoxDialog onClose={() => setOpen(false)} />}
  </div>;
}

type CardProps = { u: Unit; p: Progress; si: number; here?: LessonKind; open: boolean; toggle: () => void; lesson: (u: Unit, k: LessonKind) => void; start: Start; go: Go };
function UnitCard({ u, p, si, here, open, toggle, lesson, start, go }: CardProps) {
  const n = KINDS.filter((k) => isDone(p, u, k.kind)).length, gold = goldIn(p, u), art = <Tile stage={si} n={unitIndex.get(u.id)!} />;
  const tale = course.stories.find((x) => !x.packs && x.after === u.id), sets = packs.filter((k) => k.after === u.id);
  return <article id={u.id} class={`unit ${open ? 'wide' : ''} ${here ? 'current' : ''}`}>
    <button type="button" class="unit-head" aria-expanded={open} onClick={toggle}>
      <span class="unit-icon" aria-hidden="true">{u.icon}</span>
      <span class="unit-name"><b><Ja m={u.title} /></b><span>{open ? u.goal : u.ru}</span></span>
      {gold === 7 ? <span class="badge gold" aria-label="Пройдено без ошибок"><Icon name="star" size={16} /></span> : n === 7 ? <span class="badge" aria-label="Пройдено"><Icon name="check" size={16} /></span> : n > 0 ? <span class="muted small nowrap">{n} из 7</span> : null}
      <span class={`turn ${open ? 'up' : ''}`}><Icon name="back" size={18} /></span>
    </button>
    {open ? <><div class="panel">{KINDS.map((k) => {
      const ok = isDone(p, u, k.kind), best = p.lessons[lessonId(u, k.kind)]?.best;
      return <button type="button" key={k.kind} class={`tile ${ok ? 'done' : ''} ${best === 100 ? 'gold' : ''} ${here === k.kind ? 'here' : ''}`} aria-label={`${k.title}${best === 100 ? ', пройдено без ошибок' : ok ? ', пройдено' : ''}`} onClick={() => lesson(u, k.kind)}>
        {ok ? <>{art}<small class="cap">{k.title}{best && best < 100 ? ` ${best}%` : ''}</small>{best === 100 && <span class="spark"><Icon name="star" size={15} /></span>}</> : <span class="tile-in"><Icon name={k.kind} /><small>{k.title}</small></span>}</button>;
    })}</div>
      {gold > 0 && gold < 7 && <p class="gold-line small"><Chest kind="red" size={30} /> Без ошибок: {gold} из 7. За все семь дадут сундук.</p>}
      {tale && <StoryRow story={tale} p={p} start={start} here />}
      {sets.length > 0 && <div class="pack-chips" role="group" aria-label={`Наборы слов к теме «${u.ru}»`}>{sets.map((k) => <button type="button" key={k.id} class={packDone(p, k) === 3 ? 'done' : ''} onClick={() => go('practice', k.id)}><span aria-hidden="true">{packDone(p, k) === 3 ? '✓' : k.icon}</span> {k.ru}</button>)}</div>}</>
      : n > 0 && <div class="panel strip" aria-hidden="true">{KINDS.map((k) => <span key={k.kind} class="tile">{isDone(p, u, k.kind) && art}</span>)}</div>}
  </article>;
}

/** Глава или рассказ: открыты все, а подсказка говорит, после какой темы будет легче. */
function StoryRow({ story, p, start, here }: { story: Story; p: Progress; start: Start; here?: boolean }) {
  const read = storyRead(p, story), n = course.stories.indexOf(story) + 1, after = unitById.get(story.after)!;
  return <button type="button" class="story-row" onClick={() => start({ mode: 'story', story })}>
    <span class="unit-icon" aria-hidden="true">{story.icon}</span>
    <span class="unit-name"><b><Ja m={story.title} /></b><span>{story.packs ? story.ru : `История, глава ${n}. ${story.ru}`}{read || here || unitDone(p, after) ? '' : `. Легче после темы «${after.ru}»`}</span></span>
    {read ? <span class="badge" aria-label="Прочитано"><Icon name="check" size={16} /></span> : <Icon name="book" size={20} />}
  </button>;
}

function TopBar({ p, go, onFlame }: { p: Progress; go: Go; onFlame: () => void }) {
  const s = streak(p), t = dayStats(p, dayKey()), min = Math.floor(t.ms / 60000), have = grains(p);
  return <div class="topbar">
    <button type="button" onClick={onFlame} aria-label={`Серия: ${days(s.run)}`}><Flame on={s.today} /><b>{s.run}</b>{s.rescue && <span class="hintdot" />}</button>
    <button type="button" onClick={() => go('me')} aria-label={`Минут сегодня: ${min} из ${p.settings.goalMin}`}><Ring value={t.ms / 60000 / p.settings.goalMin} /><b>{min}/{p.settings.goalMin} мин</b></button>
    <button type="button" onClick={() => go('me', 'wardrobe')} aria-label={`В запасе ${grainsN(have)}`}><Fish /><b>{have}</b></button>
  </div>;
}

// ——— Практика ———
export function Practice({ start, sub, go, back }: { start: Start; sub: string; go: Go; back: () => void }) {
  const { p } = useStore();
  const open = (s: string) => go('practice', s);
  const due = dueCount(p), met = metCount(p), own = ownWords(p).length, none = met === 0;
  const chapters = course.stories.filter((s) => !s.packs), tales = course.stories.filter((s) => s.packs);
  const pack = packById.get(sub), sounds = course.sounds.find((g) => sub === `snd:${g.id}`), talk = sub.startsWith('dlg:') ? unitById.get(sub.slice(4)) : undefined;
  const top = <button type="button" class="back" onClick={back}><Icon name="back" /> Назад</button>;
  const rows = (list: Story[]) => <div class="list">{list.map((s) => <StoryRow key={s.id} story={s} p={p} start={start} />)}</div>;
  if (pack) return <PackView pack={pack} start={start} onExit={back} />;
  if (sounds) return <SoundGame key={sub} set={sounds} onExit={back} />;
  if (sub === 'kana') return <KanaPage start={start} go={open} onExit={back} />;
  if (sub === 'kana:hira' || sub === 'kana:kata') return <KanaCheck key={sub} set={sub === 'kana:hira' ? 'hira' : 'kata'} onExit={back} />;
  if (sub === 'verbs') return <VerbTrainer start={start} onExit={back} />;
  if (sub === 'packs') return <Packs open={(k) => open(k.id)} onExit={back} />;
  if (sub === 'talks') return <Talks start={start} onExit={back} />;
  if (sub === 'own') return <OwnWords start={start} onExit={back} />;
  if (sub === 'chapters') return <div class="page">{top}<h1>История про кошку</h1><p class="muted">Аня переехала в Японию, и каждый вечер к ней приходит белая кошка. Десять коротких глав, каждая чуть сложнее.</p>{rows(chapters)}</div>;
  if (sub === 'tales') return <div class="page">{top}<h1>Короткие рассказы</h1><p class="muted">Слова из наборов встречаются здесь снова, уже в живом тексте.</p>{rows(tales)}</div>;
  if (sub === 'sounds') return <div class="page">{top}<h1>Звуки</h1><p class="muted">Слушай и выбирай, какое слово прозвучало. Голоса меняются, чтобы ухо привыкало к звуку, а не к одной дикторше.</p>
    <div class="list">{course.sounds.map((g) => <button type="button" key={g.id} onClick={() => open(`snd:${g.id}`)}><b>{g.title}</b><span>{g.pairs.slice(0, 2).map((x, i) => <span key={x[0]}>{i > 0 && '; '}<Ja m={x[0]} /> и <Ja m={x[2]} /></span>)}</span></button>)}</div></div>;
  if (sub === 'dialogues') return <div class="page">{top}<h1>Диалоги</h1><p class="muted">Послушай разговор или сыграй одну из ролей.</p>
    {course.stages.map((s) => <section key={s.id} class="pack-group"><h2>{s.title}</h2><div class="list">{s.units.map((u) => <button type="button" key={u.id} class="story-row" onClick={() => open(`dlg:${u.id}`)}><span class="unit-icon" aria-hidden="true">{u.icon}</span><span class="unit-name"><b>{u.dialogue.title}</b><span><Ja m={u.title} /></span></span>{isDone(p, u, 'dialogue') && <span class="badge" aria-label="Пройдено"><Icon name="check" size={16} /></span>}</button>)}</div></section>)}</div>;
  if (talk) return <div class="page">{top}<h1>{talk.dialogue.title}</h1>
    <section class="block"><h3>Сыграть роль</h3><p>Три круга с тем же диалогом, и с каждым подсказок меньше. За кого говоришь?</p>
      <div class="row wrap">{[...new Set(talk.dialogue.lines.map((l) => l.who))].map((who) => <button type="button" class="btn small" key={who} onClick={() => start({ mode: 'role', unit: talk, who })}>{who}</button>)}</div></section>
    <DialoguePlayer lines={talk.dialogue.lines} /></div>;

  const of = (n: number, all: number) => `${n} из ${all}`;
  type Item = { title: string; text: string; icon: string; off?: boolean; hot?: boolean; run: () => void };
  const groups: [string, Item[]][] = [
    ['Вспомнить', [
      { title: 'Повторение', text: due ? `Ждут ${due} ${plural(due, 'карточка', 'карточки', 'карточек')}` : none ? 'После первого урока' : 'Всё повторено', icon: 'practice', off: !due, hot: due > 0, run: () => start(reviewSession(p)) },
      { title: 'Слабые слова', text: none ? 'После первого урока' : '12 самых непрочных', icon: 'star', off: none, run: () => start({ mode: 'review', ids: weakCards(p, 12) }) },
      { title: 'На скорость', text: none ? 'После первого урока' : 'Узнать слова за минуту', icon: 'final', off: none, run: () => start({ mode: 'speed' }) },
      { title: 'Мои слова', text: own ? wordsN(own) : 'Слова с улицы', icon: 'words2', run: () => open('own') },
    ]],
    ['Узнать новое', [
      { title: 'Азбуки', text: kanaDone(p, 'hira') && kanaDone(p, 'kata') ? 'Все знаки знакомы' : 'Хирагана и катакана', icon: 'pen', run: () => open('kana') },
      { title: 'Слова по темам', text: `Встречались ${of(met, wordById.size)}`, icon: 'words1', run: () => open('packs') },
      { title: 'Формы слов', text: 'て, ない, た и другие', icon: 'grammar', run: () => open('verbs') },
    ]],
    ['Читать и слушать', [
      { title: 'История про кошку', text: `Главы: ${of(chapters.filter((s) => storyRead(p, s)).length, chapters.length)}`, icon: 'book', run: () => open('chapters') },
      { title: 'Короткие рассказы', text: `Прочитано ${of(tales.filter((s) => storyRead(p, s)).length, tales.length)}`, icon: 'book', run: () => open('tales') },
      { title: 'Диалоги', text: 'Слушать и играть роль', icon: 'dialogue', run: () => open('dialogues') },
      { title: 'Звуки', text: 'Похожие слова на слух', icon: 'sound', run: () => open('sounds') },
    ]],
    ['Говорить', [
      { title: 'Фразы вслух', text: canRecognize() ? '10 фраз, приложение слушает' : '10 фраз, сравнить с образцом', icon: 'mic', run: () => start({ mode: 'speaking' }) },
      { title: 'Рассказ на время', text: `Темы: ${of(course.talks.filter((t) => talkDone(p, t)).length, course.talks.length)}`, icon: 'phrases', run: () => open('talks') },
    ]],
  ];
  return <div class="page"><h1>Практика</h1>
    {groups.map(([title, cards]) => <section key={title} class="pack-group"><h2>{title}</h2>
      <div class="cards">{cards.map((c) => <button type="button" key={c.title} class={`card-btn ${c.hot ? 'hot' : ''}`} disabled={c.off} onClick={c.run}><Icon name={c.icon} size={24} /><b>{c.title}</b><span>{c.text}</span></button>)}</div></section>)}
  </div>;
}

const ROUNDS = 10;
function SoundGame({ set, onExit }: { set: SoundSet; onExit: () => void }) {
  const rounds = useMemo(() => Array.from({ length: ROUNDS }, (_, i) => { const p = set.pairs[i % set.pairs.length]; return { p, right: Math.random() < 0.5 ? 0 : 2, v: VOICES[i % VOICES.length] }; }), [set]);
  const order = useMemo(() => shuffle(rounds), [rounds]);
  const [i, setI] = useState(0);
  const [pick, setPick] = useState<number | null>(null);
  const [score, setScore] = useState(0);
  const r = order[i], snd = (n: number) => `${r.p[n]}#${r.v}`;
  useEffect(() => { if (r) void play(snd(r.right)); }, [i]);
  const choose = (n: number) => {
    if (pick !== null) return;
    setPick(n);
    const ok = n === r.right;
    if (ok) setScore(score + 1);
    (ok ? fx.right : fx.wrong)();
    if (!ok) setTimeout(() => void play(snd(r.right)), 400);
  };
  if (!r) return <div class="page center"><Cat mood={score >= 8 ? 'happy' : 'ok'} /><h1>{score} из {ROUNDS}</h1><p>{score >= 8 ? 'Ухо уже различает эти звуки.' : 'Нормально для начала. Вернись к этой паре завтра.'}</p><button type="button" class="btn primary" onClick={onExit}>Готово</button></div>;
  return <div class="page"><button type="button" class="back" onClick={onExit}><Icon name="back" /> Назад</button>
    <h1>{set.title}</h1><p class="muted">{set.hint}</p>
    <div class="bar"><i style={{ width: `${(i / ROUNDS) * 100}%` }} /></div>
    <div class="prompt"><div class="row"><Say text={snd(r.right)} big key={`a${i}`} /><Say text={snd(r.right)} slow key={`b${i}`} /></div></div>
    <div class="options two">{[0, 2].map((n) => <button type="button" key={n} class={`option ${pick !== null && n === r.right ? 'right' : ''} ${pick === n && n !== r.right ? 'wrong' : ''}`} onClick={() => (pick === null ? choose(n) : void play(snd(n)))}><span><b><Ja m={r.p[n] as string} /></b><br /><small>{r.p[n + 1]}</small></span></button>)}</div>
    {pick !== null && <><p class="muted">Нажми на слова и сравни их на слух.</p><button type="button" class="btn primary wide" onClick={() => { setPick(null); setI(i + 1); }}>Дальше</button></>}
  </div>;
}

// ——— Справочник ———
export function Reference() {
  const { p } = useStore();
  const [tab, setTab] = useState<'words' | 'grammar' | 'kanji' | 'verbs' | 'method'>('grammar');
  const [q, setQ] = useState('');
  const find = plain(q);
  const hit = (...t: string[]) => !find || t.some((x) => plain(x).includes(find) || plain(kana(x)).includes(find));
  return <div class="page"><h1>Справочник</h1>
    <div class="seg" role="tablist">{([['grammar', 'Правила'], ['verbs', 'Формы'], ['kanji', 'Знаки'], ['words', 'Слова'], ['method', 'Методика']] as const).map(([id, t]) => <button type="button" key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)}>{t}</button>)}</div>
    {tab !== 'method' && <input type="search" class="search" placeholder={tab === 'words' ? 'По-русски, каной или иероглифами' : tab === 'kanji' ? 'Иероглиф, чтение или смысл' : tab === 'verbs' ? 'Слово, перевод или любая форма' : 'Искать правило'} aria-label="Поиск" value={q} onInput={(e) => setQ((e.target as HTMLInputElement).value)} />}
    {tab === 'grammar' && <div class="tips">{units.filter((u) => hit(u.tip.title, u.title, u.ru, ...u.tip.body)).map((u) => <details key={u.id}><summary><b>{u.tip.title}</b><small>{stageOf(u).level}, {u.ru}</small></summary><TipBody body={u.tip.body} /></details>)}</div>}
    {tab === 'words' && units.map((u) => {
      const w = u.words.filter((x) => hit(...x.ja, ...x.ru));
      return w.length > 0 && <section key={u.id}><h3><Ja m={u.title} /> <small class="muted">{u.ru}</small></h3>
        <ul class="words">{w.map((x) => { const s = strength(p.cards[x.id]); return <li key={x.id}><Say text={x.ja[0]} /><span class="w"><b>{x.ja.map((m, i) => <span key={m}>{i > 0 && ' / '}<Ja m={m} /></span>)}</b><span>{ruOf(x)}{x.note ? ` (${x.note})` : ''}</span></span><Strength n={s} /></li>; })}</ul></section>;
    })}
    {tab === 'words' && packs.map((k) => {
      if (!find) return <PackDetails key={k.id} pack={k} />;
      const w = k.words.filter((x) => hit(...x.ja, ...x.ru));
      return w.length > 0 && <section key={k.id}><h3><Ja m={k.title} /> <small class="muted">{k.ru}</small></h3><ul class="words">{w.map((x) => <PackWord key={x.id} word={x} />)}</ul></section>;
    })}
    {tab === 'kanji' && <KanjiList q={q} />}
    {tab === 'verbs' && <VerbList q={q} />}
    {tab === 'method' && <Method />}
  </div>;
}

/** Наборы длинные, поэтому их слова рисуем, только когда набор открыли. */
function PackDetails({ pack }: { pack: Pack }) {
  const [open, setOpen] = useState(false);
  return <details class="pack-details" onToggle={(e) => setOpen((e.target as HTMLDetailsElement).open)}><summary><b>{pack.icon} {pack.ru}</b><small><Ja m={pack.title} /></small></summary>{open && <ul class="words">{pack.words.map((w) => <PackWord key={w.id} word={w} />)}</ul>}</details>;
}

const A = ({ href, children }: { href: string; children: string }) => <a href={href} target="_blank" rel="noreferrer">{children}</a>;
function Method() {
  return <div class="tip method">
    <p>Курс собран по исследованиям о том, как учат языки. Вот что из них взято и чему верить не до конца.</p>
    <h3>Повторение через растущие промежутки</h3>
    <p>Слова, иероглифы и правила возвращаются, когда ты вот-вот их забудешь. Метаанализ 48 экспериментов нашёл, что занятия с промежутками помогают учить второй язык. Когда показать карточку, решает алгоритм FSRS: он рассчитывает на 90% верных ответов. <A href="https://eld.bl.uk/catalog/100152978253_0x000001">Kim, Webb, 2022</A>, <A href="https://docs.ankiweb.net/faqs/what-spaced-repetition-algorithm">об FSRS</A></p>
    <h3>Вспоминать, а не узнавать</h3>
    <p>Выбрать из четырёх вариантов легко, но говорить это не учит. Поэтому чем прочнее слово, тем чаще его нужно написать с нуля, без подсказок. <A href="https://www.degruyterbrill.com/document/doi/10.1515/iral-2015-0022/html?lang=en">Исследование форматов вспоминания</A></p>
    <h3>Иероглифы вместе со словами</h3>
    <p>Чтение у иероглифа зависит от слова, поэтому списков чтений наизусть здесь нет. Знак ты встречаешь вместе с двумя-тремя словами, где он живёт, и проверяется именно слово.</p>
    <h3>Фуригана, которая уходит</h3>
    <p>С чтениями над иероглифами в тексте легче догадаться о незнакомом слове: так вышло в одной магистерской работе, где студенты читали один и тот же текст с фуриганой и без. Но если она стоит всегда, взгляд привыкает к ней, а не к знаку. Поэтому у прочно выученных слов чтение прячется. Вторая часть это наше решение, а не вывод из опыта. <A href="https://scholarsarchive.byu.edu/etd/3235">Palmer, 2012</A></p>
    <h3>Писать от руки</h3>
    <p>Честно: доказательств мало. В предварительном опыте с пятью учениками письмо от руки помогало вспомнить форму знака, а набор на клавиатуре его чтение. В другом опыте, с 33 людьми и индонезийскими словами, тест на память разницы между ручкой и клавиатурой не показал. Поэтому прописей немного, и их можно выключить в настройках. <A href="https://www.jstage.jst.go.jp/article/jlem/32/1/32_84/_article/-char/en">Sugaya, 2025</A>, <A href="https://pmc.ncbi.nlm.nih.gov/articles/PMC8222525">Ihara и коллеги, 2021</A></p>
    <h3>Звуки разными голосами</h3>
    <p>Долгие гласные, паузы и высоту тона в «Звуках» произносят три голоса. Тренировка на разных голосах заметно улучшает слух на звуки чужого языка: это видно по 79 исследованиям. <A href="https://www.cambridge.org/core/product/6ABB8C1F32D88D53EA8D05A4565E76F6/core-reader">Uchihara, Karas, Thomson, 2025</A></p>
    <p>Линия над новым словом показывает, где голос выше. Уголок вниз значит, что тон падает. Это токийское произношение, в Осаке и Киото тон другой.</p>
    <h3>Грамматика и формы вперемешку</h3>
    <p>В упражнениях попадаются правила из прошлых тем, а в тренажёре форм разные формы идут подряд. Так труднее, зато в опытах с испанскими глаголами через неделю помнилось больше. За один присест выигрыша не было. <A href="https://sc-pan.github.io/pdf/PTLOR_2019W.pdf">Pan и коллеги, 2019</A>, <A href="https://sc-pan.github.io/pdf/PRKL_2024.pdf">2024</A></p>
    <h3>Объяснять ошибку</h3>
    <p>После ошибки видно, какое слово не совпало и почему. В двухмесячном исследовании такое объяснение чаще давало больше, чем пометка «верно или неверно», но на сложную устную речь это не перешло. Если приложение не уверено в причине, оно промолчит. <A href="https://lirias.kuleuven.be/retrieve/566455">Диссертация F. Cornillie</A></p>
    <h3>Истории</h3>
    <p>Из чтения и слушания слова запоминаются сами, но понемногу: в среднем 13–17% незнакомых. Поэтому слово из истории можно отправить в повторение. <A href="https://www.cambridge.org/core/product/E38E3468FD2090B1FA3051051DE8E70C">Webb, Uchihara, Yanagisawa, 2023</A></p>
    <h3>Одно и то же три раза</h3>
    <p>Роль в диалоге и рассказ на время повторяются трижды. Повторять один и тот же рассказ всё быстрее полезно для беглости, а точность растёт, если ошибки ещё и разбирают. Исследование небольшое, 36 человек. <A href="https://discovery.ucl.ac.uk/10128571/1/LTR2021.pdf">Tran, Saito, 2021</A></p>
    <h3>Четыре части занятия</h3>
    <p>Пол Нейшн советует делить время поровну: понимать, говорить и писать, разбирать язык, тренировать беглость. Отсюда уроки темы: слова, иероглифы, грамматика, фразы, диалог и беглость. <A href="https://core.ac.uk/download/357330216.pdf">The Four Strands</A></p>
    <h3>Зачем здесь игра</h3>
    <p>Чтобы хотелось вернуться завтра. Для серии хватает одного урока: когда Duolingo отделил серию от дневной цели, через две недели с ним оставалось на 3,3% больше людей. <A href="https://blog.duolingo.com/improving-the-streak">Опыт Duolingo</A></p>
    <p>Пропуск прощается. В опыте с недельной целью люди с парой запасных дней справлялись чаще, чем люди со строгим планом. <A href="https://marketing.wharton.upenn.edu/wp-content/uploads/2016/10/Designing-More-Effective-Goals-by-Using-Emergency-Reserves-A-Field-Experiment.pdf">Исследование о запасных днях</A></p>
    <p>Ошибки ничего не отнимают: сердечки, которые остались к концу урока, превращаются в рыбок. Чудес от игры не жди, по метаанализу она помогает учиться немного. Дело делают занятия, а не рыбки. <A href="https://opus.bibliothek.uni-augsburg.de/opus4/files/109056/109056.pdf">Sailer, Homner, 2020</A></p>
    <h3>Честно о границах</h3>
    <p>В темах и наборах {wordById.size} слов и {kanjiBy.size} иероглифов. Это объём N5 и большей части N4 с основами N3: хватит, чтобы съездить, договориться и поболтать, но не чтобы свободно читать новости. Приложения хорошо дают слова и грамматику, а живую речь хуже, поэтому говори с людьми с первых недель. Голоса здесь синтезированные, не записи носительниц, и тексты носителем языка не проверены.</p>
  </div>;
}

// ——— Первый запуск ———
export function Welcome({ start, go }: { start: Start; go: Go }) {
  const [step, setStep] = useState<'hello' | 'time' | 'level' | 'test' | 'done'>('hello');
  const [min, setMin] = useState(15);
  const [auth, setAuth] = useState(false);
  const [found, setFound] = useState<{ unit: Unit; weak: boolean } | null>(null);
  const open = (from: Unit) => { startFrom(from); setSettings({ goalMin: min, onboarded: true }); };
  const begin = (from: Unit) => { open(from); start({ mode: 'lesson', unit: from, kind: 'words1' }); };
  if (step === 'test') return <div class="session welcome"><header class="session-top"><button type="button" class="icon-btn" aria-label="Прервать проверку" onClick={() => setStep('level')}><Icon name="close" /></button><b>Проверка уровня</b></header>
    <Placement onDone={(unit, weak) => { setFound({ unit, weak }); setStep('done'); }} /></div>;
  if (step === 'done' && found) {
    const i = unitIndex.get(found.unit.id)!, soft = units[Math.max(0, i - 3)];
    return <div class="session welcome"><div class="scroll"><div class="body center"><Cat size={130} mood="happy" />
      <h1>Твоя тема: <Ja m={found.unit.title} /></h1><p>{found.unit.ru}. {placeText(found.unit)} Слова из них придут в повторение: вдруг что-то забылось.</p>
      {found.weak && <p class="note">Кана местами подзабылась. Пройди «Азбуки» в «Практике», там есть быстрая проверка.</p>}
      <p class="muted small">Все темы открыты, вернуться назад или забежать вперёд можно всегда.</p></div></div>
      <div class="foot col"><button type="button" class="btn primary wide" onClick={() => begin(found.unit)}>Начать отсюда</button>
        {found.weak && <button type="button" class="btn wide" onClick={() => { open(found.unit); go('practice', 'kana'); }}>Сначала азбуки</button>}
        {i > 0 && <button type="button" class="btn ghost wide" onClick={() => begin(soft)}>Чуть раньше: {soft.ru.toLowerCase()}</button>}</div></div>;
  }
  return <div class="session welcome"><div class="scroll"><div class="body center"><Cat size={150} mood="happy" />
    {step === 'hello' ? <><h1 lang="ja">行こう！</h1><p>Это Iko, японский для поездки и для жизни в Японии. Моти пойдёт домой через всю страну, а ты вместе с ней.</p><Swatches /></>
      : step === 'time' ? <><h1>Сколько минут в день?</h1><p>Лучше понемногу, но каждый день. Поменять можно в любой момент.</p><div class="options mins">{[10, 15, 20, 30].map((m) => <button type="button" key={m} class={`option ${min === m ? 'picked' : ''}`} aria-pressed={min === m} onClick={() => setMin(m)}>{m} минут</button>)}</div></>
        : <><h1>С чего начать?</h1><p>Если японский уже знаком, короткая проверка найдёт твою тему. Это 5 минут: немного каны, потом слова и фразы. Не знаешь ответа, так и отвечай.</p></>}
  </div></div>
    <div class="foot col">{step === 'hello' ? <><button type="button" class="btn primary wide" onClick={() => setStep('time')}>Начать</button><button type="button" class="btn ghost wide" onClick={() => setAuth(true)}>У меня есть профиль</button></>
      : step === 'time' ? <button type="button" class="btn primary wide" onClick={() => setStep('level')}>Дальше</button>
        : <><button type="button" class="btn primary wide" onClick={() => setStep('test')}>Проверить уровень</button><button type="button" class="btn ghost wide" onClick={() => { open(units[0]); start({ mode: 'kana', row: course.kana[0] }); }}>Учу с нуля, с азбуки</button></>}</div>
    {auth && <Auth onClose={() => setAuth(false)} />}
  </div>;
}
