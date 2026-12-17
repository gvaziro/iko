import { useEffect, useRef, useState } from 'preact/hooks';
import { audioReady, downloadAudio } from '../lib/audio';
import { kanjiBy, wordById } from '../lib/course';
import { deal, grains, ITEMS, km, ownedCount, records, trip } from '../lib/game';
import { canRecognize, isIOS, standalone } from '../lib/speech';
import { ACHIEVEMENTS, ApiError, dayKey, dayStats, exportFile, hasServer, importFile, kanjiCount, learnedCount, metCount, PALETTES, resetProgress, setSettings, signIn, signOut, streak, syncNow, totals, useStore } from '../lib/store';
import type { Progress } from '../lib/types';
import { Fish, Flame, Icon } from './art';
import { days, Dialog, toast, wordsN } from './common';
import { BoxCall, BoxDialog, gift, Moti, SetsPage, StreakDialog, TripPage, Wardrobe, Week } from './game';
import { FURI, Text } from './ja';
import { Scene } from './scenes';

// ——— Профиль ———
export function Me({ sub, go, back }: { sub: string; go: (tab: string, sub?: string) => void; back: () => void }) {
  const { p, account } = useStore();
  const [flame, setFlame] = useState(false);
  const [all, setAll] = useState(false);
  const [open, setOpen] = useState(false);
  if (sub.startsWith('wardrobe')) return <Wardrobe key={sub} onExit={back} go={go} first={sub.split(':')[1]} />;
  if (sub === 'sets') return <SetsPage onExit={back} go={go} />;
  if (sub === 'trip') return <TripPage onExit={back} />;
  if (sub === 'settings') return <Settings onExit={back} />;
  const s = streak(p), t = totals(p), way = trip(km(p)), b = deal(p), top = records(p);
  const got = ACHIEVEMENTS.filter((a) => p.ach[a.id]).sort((x, y) => p.ach[y.id] - p.ach[x.id]), ahead = ACHIEVEMENTS.filter((a) => !p.ach[a.id]);
  const shown = all ? [...got, ...ahead] : [...got.slice(0, 3), ...ahead.slice(0, 3)];
  return <div class="page"><div class="row between"><h1>{account ? account.name : 'Профиль'}</h1>
    <button type="button" class="btn small" onClick={() => go('me', 'settings')}><Icon name="gear" size={20} /> Настройки</button></div>
    <BoxCall onOpen={() => setOpen(true)} />
    <div class="duo">
      <button type="button" class="big-card" onClick={() => go('me', 'wardrobe')}><span class="mirror"><Moti size={94} /></span><b>Гардероб</b><span class="muted">Вещей: {ownedCount(p)} из {ITEMS.length}</span><span class="purse"><Fish size={18} /> {grains(p)}</span></button>
      <button type="button" class="big-card" onClick={() => go('me', 'trip')}><Scene name={(way.next ?? way.at).scene} /><b>Дорога домой</b><span class="muted">{way.next ? `${way.next.ru}: ещё ${way.left} км` : 'Пройдена вся!'}</span></button>
    </div>
    <button type="button" class="block streak-card" onClick={() => setFlame(true)}><span class="row"><Flame on={s.today} /><b>{s.rescue ? `Серию ${days(s.rescue.run)} можно вернуть` : s.run > 0 ? `Серия: ${days(s.run)}` : 'Серия начнётся с первого урока'}</b></span><Week />
      {s.rescue ? <span class="small">{s.rescue.left === 2 ? 'Два урока' : 'Ещё один урок'} сегодня, и она продолжится.</span> : b ? <span class="small muted">Уговор: {b.done} из {days(b.n)}</span> : <span class="small muted">Заморозок в запасе: {s.hold}. Можно заключить уговор с Моти.</span>}</button>
    <dl class="stats four">
      <div><dt>Знаю прочно</dt><dd>{wordsN(learnedCount(p))}</dd></div>
      <div><dt>Встречались</dt><dd>{metCount(p)} из {wordById.size}</dd></div>
      <div><dt>Иероглифы</dt><dd>{kanjiCount(p)} из {kanjiBy.size}</dd></div>
      <div><dt>Время</dt><dd>{t.ms < 3600000 ? `${Math.round(t.ms / 60000)} мин` : `${(t.ms / 3600000).toFixed(1).replace('.', ',')} ч`}</dd></div>
    </dl>
    <h2>Рекорды</h2>
    <dl class="stats three"><div><dt>За день</dt><dd>{top.day} км</dd></div><div><dt>За неделю</dt><dd>{top.week} км</dd></div><div><dt>Цепочка</dt><dd>{top.combo}</dd></div></dl>
    <div class="row between"><h2>Награды</h2><span class="muted">{got.length} из {ACHIEVEMENTS.length}</span></div>
    <ul class="awards">{shown.map((a) => <li key={a.id} class={p.ach[a.id] ? 'got' : ''}><span aria-hidden="true">{a.icon}</span><div><b><Text m={a.title} /></b><small>{a.about}{gift(a.id)}</small></div></li>)}</ul>
    <button type="button" class="btn ghost" onClick={() => setAll(!all)}>{all ? 'Свернуть' : 'Все награды'}</button>
    <h2>Последние 12 недель</h2>
    <Calendar p={p} />
    {flame && <StreakDialog onClose={() => setFlame(false)} />}
    {open && <BoxDialog onClose={() => setOpen(false)} />}
  </div>;
}

/** Выбор цвета. Каждый образец раскрашен переменными своей темы, поэтому выглядит как она сама. */
export function Swatches() {
  const { p } = useStore(), dark = document.documentElement.dataset.theme;
  return <div class="swatches" role="radiogroup" aria-label="Цвет">{PALETTES.map((c) => <button type="button" key={c.id} role="radio" aria-checked={p.settings.color === c.id} data-color={c.id} data-theme={dark} onClick={() => setSettings({ color: c.id })}>
    <span class="swatch"><i /><i /><i /></span><small>{c.title}</small></button>)}</div>;
}

function Settings({ onExit }: { onExit: () => void }) {
  const { p, account, sync } = useStore();
  const [auth, setAuth] = useState(false);
  const [reset, setReset] = useState(false);
  const [server, setServer] = useState<boolean | null>(null);
  const file = useRef<HTMLInputElement>(null);
  useEffect(() => { void hasServer().then(setServer); }, []);
  const set = p.settings;
  const status = { ok: 'Прогресс сохранён на сервере', busy: 'Сохраняю…', offline: 'Нет связи. Сохраню, когда появится', login: 'Нужно войти заново', off: '' }[sync];
  return <div class="page"><button type="button" class="back" onClick={onExit}><Icon name="back" /> Назад</button>
    <h1>Настройки</h1>
    <section class="block"><h3>Оформление</h3><Swatches />
      <div class="seg wide" role="tablist" aria-label="Свет">{([['auto', 'Авто'], ['light', 'Светлая'], ['dark', 'Тёмная']] as const).map(([id, name]) => <button type="button" key={id} role="tab" aria-selected={set.theme === id} onClick={() => setSettings({ theme: id })}>{name}</button>)}</div></section>
    <section class="block"><h3>Чтение над иероглифами</h3>
      <div class="seg wide" role="tablist" aria-label="Чтения">{FURI.map((f) => <button type="button" key={f.id} role="tab" aria-selected={set.furi === f.id} onClick={() => setSettings({ furi: f.id })}>{f.title}</button>)}</div>
      <p class="small muted">{FURI.find((f) => f.id === set.furi)!.about}. В уроке это меняет кнопка 字 наверху.</p></section>
    <section class="block settings">
      <label>Цель на день<select value={set.goalMin} onChange={(e) => setSettings({ goalMin: Number((e.target as HTMLSelectElement).value) })}>{[5, 10, 15, 20, 30, 45].map((m) => <option key={m} value={m}>{m} минут</option>)}</select></label>
      <Toggle on={set.quick} set={(quick) => setSettings({ quick })} title="Сразу дальше" about="После верного ответа урок идёт сам, без кнопки" />
      <Toggle on={set.hearts} set={(hearts) => setSettings({ hearts })} title="Сердечки" about="Сколько осталось к концу урока, столько рыбок в награду" />
      <Toggle on={set.speak} set={(speak) => setSettings({ speak })} title="Задания вслух" about={canRecognize() ? 'Речь распознаёт браузер, запись может уходить его разработчику' : 'Запись остаётся на устройстве'} />
      <Toggle on={set.write} set={(write) => setSettings({ write })} title="Прописи" about="Писать знаки пальцем, черта за чертой" />
      <Toggle on={set.sounds} set={(sounds) => setSettings({ sounds })} title="Звуковые сигналы" />
    </section>
    <section class="block"><h3>{account ? `Профиль: ${account.name}` : 'Профиль на сервере'}</h3>
      {account ? <><p>{status}</p><div class="row wrap"><button type="button" class="btn small" onClick={() => void syncNow()}>Сохранить сейчас</button>{sync === 'login' && <button type="button" class="btn small" onClick={() => setAuth(true)}>Войти</button>}<button type="button" class="btn ghost small" onClick={() => void signOut()}>Выйти</button></div></>
        : server === false ? <p>Прогресс хранится только на этом устройстве. Войти в профиль можно, когда приложение открыто со своего сервера.</p>
          : <><p>Войди, чтобы заниматься и на телефоне, и на компьютере. У каждого в семье свой профиль.</p><button type="button" class="btn small" onClick={() => setAuth(true)}>Войти или создать профиль</button></>}
    </section>
    <Offline />
    {!standalone() && <section class="block"><h3>На экран телефона</h3><p>{isIOS ? 'В Safari нажми «Поделиться», затем «На экран „Домой“».' : 'Открой меню браузера и выбери «Установить приложение».'}</p><InstallButton /></section>}
    <section class="block"><h3>Копия прогресса</h3><div class="row wrap"><button type="button" class="btn small" onClick={exportFile}>Скачать файл</button><button type="button" class="btn small" onClick={() => file.current?.click()}>Загрузить файл</button><button type="button" class="btn ghost small danger" onClick={() => setReset(true)}>Начать сначала</button></div>
      <input ref={file} type="file" accept="application/json" hidden onChange={async (e) => { const i = e.target as HTMLInputElement, f = i.files?.[0]; i.value = ''; if (f) await importFile(f).then(() => toast('Прогресс загружен'), (x: Error) => toast(x.message)); }} /></section>

    <section class="block"><h3>Чем сделано</h3><p class="small">Озвучка: VOICEVOX Nemo. Порядок черт: <a href="https://kanjivg.tagaini.net" target="_blank" rel="noreferrer">KanjiVG</a>, Ulrich Apel, лицензия CC BY-SA 3.0. Шрифты Zen Maru Gothic и Rubik, лицензия OFL.</p></section>

    {auth && <Auth onClose={() => setAuth(false)} />}
    {reset && <Dialog label="Сброс" onClose={() => setReset(false)}><h2>Стереть прогресс?</h2><p>Уроки, слова и серия обнулятся{account ? ' на всех твоих устройствах' : ''}. Вернуть их можно только из скачанного файла.</p>
      <div class="col"><form method="dialog"><button class="btn primary wide">Оставить</button></form><button type="button" class="btn ghost wide danger" onClick={() => { resetProgress(); setReset(false); toast('Начинаем с чистого листа'); }}>Стереть</button></div></Dialog>}
  </div>;
}

const Toggle = ({ on, set, title, about }: { on: boolean; set: (v: boolean) => void; title: string; about?: string }) => (
  <label class="toggle"><span>{title}{about && <small>{about}</small>}</span><input type="checkbox" role="switch" checked={on} onChange={(e) => set((e.target as HTMLInputElement).checked)} /></label>
);

function Calendar({ p }: { p: Progress }) {
  const s = streak(p), goal = p.settings.goalMin * 60000;
  const end = new Date(); end.setHours(12, 0, 0, 0);
  const shift = (end.getDay() + 6) % 7; // неделя начинается с понедельника
  const cells = Array.from({ length: 11 * 7 + shift + 1 }, (_, i) => { const d = new Date(end); d.setDate(d.getDate() - (11 * 7 + shift - i)); const k = dayKey(+d), m = dayStats(p, k).ms; return { k, m, l: s.frozen.has(k) ? 'ice' : m <= 0 ? '' : m < goal / 2 ? 'l1' : m < goal ? 'l2' : 'l3' }; });
  return <div class="cal" role="img" aria-label="Занятия за 12 недель">{cells.map((c) => <i key={c.k} class={c.l} title={`${c.k.split('-').reverse().join('.')}: ${c.l === 'ice' ? 'заморозка' : `${Math.round(c.m / 60000)} мин`}`} />)}</div>;
}

const AUDIO_MB = 115;
function Offline() {
  const [st, setSt] = useState<{ have: number; all: number } | null>(null);
  const [busy, setBusy] = useState<AbortController | null>(null);
  useEffect(() => { void audioReady().then(setSt); }, []);
  if (!st || !('caches' in window)) return null;
  const run = async () => {
    const c = new AbortController();
    setBusy(c);
    try { await downloadAudio((have, all) => setSt({ have, all }), c.signal); } catch { if (!c.signal.aborted) toast('Не всё скачалось. Проверь связь и нажми ещё раз.'); }
    setBusy(null);
  };
  const full = st.have >= st.all;
  return <section class="block"><h3>Занятия без интернета</h3>
    <p>{full ? 'Весь звук уже на устройстве.' : `Уроки работают и без сети, а звук лучше скачать заранее: около ${AUDIO_MB} МБ. Сначала скачается курс, потом наборы слов. Остановить можно в любой момент.`}</p>
    {!full && <><div class="bar"><i style={{ width: `${(st.have / st.all) * 100}%` }} /></div><button type="button" class="btn small" onClick={() => (busy ? busy.abort() : void run())}>{busy ? `Остановить (${Math.round((st.have / st.all) * 100)}%)` : <><Icon name="down" size={18} /> Скачать звук</>}</button></>}
  </section>;
}

let installEvent: any = null;
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvent = e; dispatchEvent(new Event('can-install')); });
function InstallButton() {
  const [can, setCan] = useState(!!installEvent);
  useEffect(() => { const f = () => setCan(true); addEventListener('can-install', f); return () => removeEventListener('can-install', f); }, []);
  return can ? <button type="button" class="btn primary" onClick={async () => { await installEvent.prompt(); installEvent = null; setCan(false); }}>Установить</button> : null;
}

export function Auth({ onClose }: { onClose: () => void }) {
  const { p, account } = useStore();
  const [mode, setMode] = useState<'login' | 'register'>(account ? 'login' : 'register');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const has = !account && Object.keys(p.lessons).length + Object.keys(p.skipped).length > 0;
  const submit = async (e: Event) => {
    e.preventDefault();
    const f = new FormData(e.target as HTMLFormElement), v = (k: string) => String(f.get(k) ?? '').trim();
    setBusy(true); setErr('');
    try { await signIn(mode, { name: v('name'), password: String(f.get('password') ?? ''), invite: v('invite') }, has && f.get('carry') === 'on'); onClose(); } catch (x) { setErr(x instanceof ApiError ? x.message : 'Не получилось войти'); }
    setBusy(false);
  };
  return <Dialog label="Профиль" onClose={onClose}>
    <div class="seg"><button type="button" aria-selected={mode === 'register'} onClick={() => setMode('register')}>Новый</button><button type="button" aria-selected={mode === 'login'} onClick={() => setMode('login')}>Уже есть</button></div>
    <form class="form" onSubmit={submit} key={mode}>
      <label>Имя<input name="name" required minLength={2} maxLength={30} autocomplete="username" defaultValue={account?.name} /></label>
      <label>Пароль<input name="password" type="password" required minLength={mode === 'register' ? 8 : 1} autocomplete={mode === 'register' ? 'new-password' : 'current-password'} />{mode === 'register' && <small>Не меньше 8 символов</small>}</label>
      {mode === 'register' && <label>Код приглашения<input name="invite" required autocomplete="off" /><small>Его знает тот, кто запустил сервер</small></label>}
      {has && <label class="toggle"><span>Перенести прогресс с этого устройства</span><input name="carry" type="checkbox" defaultChecked={mode === 'register'} /></label>}
      {err && <p class="err" role="alert">{err}</p>}
      <button class="btn primary wide" disabled={busy}>{busy ? 'Секунду…' : mode === 'register' ? 'Создать профиль' : 'Войти'}</button>
    </form></Dialog>;
}

