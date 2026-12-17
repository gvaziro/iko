import { render } from 'preact';
import { useEffect, useLayoutEffect, useState } from 'preact/hooks';
import './styles.css';
import { unlockAudio } from './lib/audio';
import { applyTheme, dueCount, init, useStore } from './lib/store';
import { Cat, Icon } from './ui/art';
import { Toasts } from './ui/common';
import { Me } from './ui/me';
import { Home, Practice, Reference, Welcome } from './ui/screens';
import { SessionView, type Session } from './ui/player';

const TABS = [['home', 'Путь', 'path'], ['practice', 'Практика', 'practice'], ['ref', 'Справочник', 'book'], ['me', 'Профиль', 'user']] as const;

// Новая версия уже скачана: перезагружаемся, как только это ничего не прервёт.
let stale = false, busy = true;
const refresh = () => { if (stale && !busy && !document.querySelector('dialog[open]')) location.reload(); };

type At = { tab: string; sub: string };
// После перезагрузки открываем тот же экран: его помнит история браузера.
const first: At = history.state?.tab ? { tab: history.state.tab, sub: history.state.sub ?? '' } : { tab: new URLSearchParams(location.search).get('tab') ?? 'home', sub: '' };
const scrolls: Record<string, number> = {}; // куда вернуть страницу после урока или кнопки «назад»

function App() {
  const { p } = useStore();
  const [at, setAt] = useState<At>(first);
  const [session, setSession] = useState<{ s: Session; n: number } | null>(null);
  const keep = () => { scrolls[`${at.tab}/${at.sub}`] = scrollY; };
  const start = (s: Session) => { keep(); history.pushState({ ...at, session: true }, ''); setSession({ s, n: Date.now() }); };
  const exit = () => { setSession(null); if (history.state?.session) history.back(); };
  const go = (tab: string, sub = '') => { keep(); delete scrolls[`${tab}/${sub}`]; history.pushState({ tab, sub }, ''); setAt({ tab, sub }); };
  const back = () => history.back();
  useEffect(() => {
    // Кнопка «назад» на телефоне закрывает урок или вложенный экран, а не приложение.
    history.scrollRestoration = 'manual';
    const pop = (e: PopStateEvent) => { setSession(null); setAt({ tab: e.state?.tab ?? 'home', sub: e.state?.sub ?? '' }); };
    addEventListener('popstate', pop);
    // Страницу перезагрузили посреди урока: сам урок не восстановить, поэтому убираем его и из истории.
    if (history.state?.session) history.back(); else history.replaceState(first, '');
    return () => removeEventListener('popstate', pop);
  }, []);
  useLayoutEffect(() => { if (!session) scrollTo(0, scrolls[`${at.tab}/${at.sub}`] ?? 0); }, [at.tab, at.sub, !session]);
  useEffect(() => { busy = !!session || !p.settings.onboarded; refresh(); });
  const due = dueCount(p);
  if (session) return <><SessionView key={session.n} session={session.s} onExit={exit} onNext={(s) => setSession({ s, n: Date.now() })} /><Toasts /></>;
  if (!p.settings.onboarded) return <><Welcome start={start} go={go} /><Toasts /></>;
  return <div class="app">
    <main>{at.tab === 'practice' ? <Practice start={start} sub={at.sub} go={go} back={back} /> : at.tab === 'ref' ? <Reference /> : at.tab === 'me' ? <Me sub={at.sub} go={go} back={back} /> : <Home start={start} go={go} />}</main>
    <nav class="nav" aria-label="Разделы"><span class="logo"><Cat size={42} /> Iko</span>
      {TABS.map(([id, title, icon]) => <button type="button" key={id} aria-current={at.tab === id ? 'page' : undefined} onClick={() => go(id)}><Icon name={icon} size={24} />{title}{id === 'practice' && due > 0 && <span class="dot" aria-label={`Ждут повторения: ${due}`}>{due > 99 ? '99+' : due}</span>}</button>)}</nav>
    <Toasts />
  </div>;
}

addEventListener('pointerdown', unlockAudio, { capture: true });
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => applyTheme());
void init().then(() => render(<App />, document.getElementById('app')!));
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  const sw = navigator.serviceWorker, had = !!sw.controller;
  sw.addEventListener('controllerchange', () => { if (had) { stale = true; refresh(); } });
  addEventListener('load', () => void sw.register('/sw.js').then((reg) => {
    // Установленное приложение может неделями не закрываться, поэтому проверяем обновления при возвращении в него.
    let last = Date.now();
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState !== 'visible' || Date.now() - last < 3600000) return;
      last = Date.now();
      void reg.update().catch(() => {});
    });
  }).catch(() => {}));
}
