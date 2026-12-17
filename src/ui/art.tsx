import type { ComponentChildren, JSX } from 'preact';
import { useId } from 'preact/hooks';
import { itemById, type Kind } from '../lib/game';
import type { Palette, Slot } from '../lib/types';
import { SKINS, UNDER, WEAR } from './wear';

// Пройденный урок становится лоскутом с японским узором. Узор повторяется через 40 точек, поэтому соседние лоскуты срастаются.
type Pal = [string, string, string, string];
// Своя пятёрка красок на каждый цвет приложения, по одной на этап.
const PALETTES: Record<Palette, Pal[]> = {
  sakura: [
    ['#fffafc', '#d4648f', '#f8bfd2', '#ffd58c'], ['#fffbf7', '#c25785', '#ffcdb0', '#f597b5'], ['#fbfdf9', '#a8628f', '#bfe0cd', '#f7b1c6'],
    ['#fdfaff', '#9a6bb3', '#e2c9ee', '#f7a6bf'], ['#fff9f9', '#b84d72', '#f7aebc', '#ffcf86'],
  ],
  ai: [
    ['#f8fbff', '#1f4e9c', '#a9c6ef', '#f2b632'], ['#fffaf0', '#1c5fa8', '#f6d58a', '#d9632f'], ['#f6fbf6', '#17695a', '#a9d6c0', '#e9b23a'],
    ['#fbf7ff', '#5a3a87', '#cdb8e6', '#f0a93b'], ['#fff8f4', '#b3432b', '#b9cdec', '#f2b632'],
  ],
  fuji: [
    ['#fcfaff', '#7d62c4', '#cdbdf0', '#ffd58c'], ['#fdfbff', '#5f6fc7', '#bcc8f5', '#f3b1d0'], ['#fafdfb', '#5c8f8a', '#bde0d6', '#cbb6ef'],
    ['#fffaff', '#a15fae', '#e6c2ec', '#9fb2ee'], ['#fffafa', '#8a5aa8', '#f4bccb', '#ffd08a'],
  ],
  matcha: [
    ['#fbfef6', '#5f8f3c', '#cde5a6', '#f6c453'], ['#f9fefb', '#2f8f6d', '#a9dfc6', '#ffd68a'], ['#fffdf3', '#8a7a2c', '#e6dd9f', '#e98e6e'],
    ['#fafefc', '#2d7f8c', '#a6dbe0', '#f8b89a'], ['#fffcf7', '#47712b', '#f6c9a6', '#d9743f'],
  ],
  momo: [
    ['#fffbf7', '#d9743f', '#ffcfad', '#f2b632'], ['#fffafa', '#c95b5b', '#f9bdb4', '#ffd68a'], ['#fdfdf6', '#8a8a3c', '#dedf9f', '#f49a63'],
    ['#fffaf9', '#a8577a', '#f3bfd0', '#ffb981'], ['#fffaf4', '#b3502a', '#9fcfc4', '#f6b23c'],
  ],
};
const grid = (xs: number[], ys: number[], f: (x: number, y: number) => JSX.Element) => ys.flatMap((y) => xs.map((x) => f(x, y)));
const hex = (x: number, y: number, r: number) => [[0, -1.33], [1, -0.667], [1, 0.667], [0, 1.33], [-1, 0.667], [-1, -0.667]].map(([a, b]) => `${x + a * r},${y + b * r}`).join(' ');
const petals = (x: number, y: number, r: number, fill: string) => [0, 72, 144, 216, 288].map((a) => <path key={a} transform={`translate(${x} ${y}) rotate(${a}) scale(${r})`} d="M0 0C-.75-.35-.6-1-.18-1L0-.82.18-1C.6-1 .75-.35 0 0Z" fill={fill} />);
/** Треугольники решётки, из которой сложен узор «лист конопли». */
const LEAF = [0, 20].flatMap((x) => [-1, 0, 1, 2].flatMap((k) => { const a = x ? 0 : 10, b = x ? 10 : 0, y = k * 20; return [[[x, y + a], [x, y + a + 20], [x + 20, y + b + (x ? 0 : 20)]], [[x + 20, y + b], [x + 20, y + b + 20], [x, y + a + (x ? 20 : 0)]]]; }));
const MOTIFS: ((p: Pal) => ComponentChildren)[] = [
  // сэйгайха, волны
  (p) => [-1, 0, 1, 2, 3, 4, 5].flatMap((r) => grid([0, 1, 2], [r * 10], (i, y) => <g key={`${r}${i}`} transform={`translate(${i * 20 + (r % 2 ? 10 : 0)} ${y + 10})`}><circle r="10" fill={p[0]} /><circle r="9" fill={p[1]} /><circle r="7" fill={p[0]} /><circle r="5.5" fill={p[2]} /><circle r="2.5" fill={p[3]} /></g>)),
  // асаноха, лист конопли
  (p) => LEAF.map((t, i) => { const c = [0, 1].map((k) => (t[0][k] + t[1][k] + t[2][k]) / 3); return <g key={i} stroke={p[1]} stroke-width="1.1"><path d={`M${t.map((v) => v.join(' ')).join('L')}Z`} fill={i % 2 ? p[2] : p[0]} /><path d={t.map((v) => `M${c.join(' ')}L${v.join(' ')}`).join('')} /></g>; }),
  // сиппо, семь сокровищ
  (p) => <>{[0, 10].flatMap((o) => grid([0, 20, 40], [0, 20, 40], (x, y) => <circle key={`${o}${x}${y}`} cx={x + o} cy={y + o} r="10" fill={p[2]} fill-opacity=".5" stroke={p[1]} stroke-width="1.3" />))}{grid([0, 10, 20, 30, 40], [0, 10, 20, 30, 40], (x, y) => ((x + y) % 20 ? <circle key={`${x}-${y}`} cx={x} cy={y} r="1.6" fill={p[3]} /> : <g key={`${x}-${y}`} />))}</>,
  // итимацу, шашечки
  (p) => grid([0, 10, 20, 30], [0, 10, 20, 30], (x, y) => ((x + y) % 20 ? <rect key={`${x}${y}`} x={x} y={y} width="10" height="10" fill={(x + y) % 40 === 10 ? p[1] : p[2]} /> : <circle key={`${x}${y}`} cx={x + 5} cy={y + 5} r="1.8" fill={p[3]} />)),
  // кикко, панцирь черепахи
  (p) => <>{[[0, 0], [20, 0], [40, 0], [10, 20], [30, 20], [-10, 20], [50, 20], [0, 40], [20, 40], [40, 40]].map(([x, y]) => <g key={`${x} ${y}`}><polygon points={hex(x, y, 10)} fill={p[0]} stroke={p[1]} stroke-width="2" /><polygon points={hex(x, y, 6)} fill={p[2]} /><circle cx={x} cy={y} r="2" fill={p[3]} /></g>)}</>,
  // уроко, чешуя
  (p) => grid([0, 10, 20, 30, 40], [0, 10, 20, 30], (x, y) => { const s = y % 20 ? 5 : 0; return <path key={`${x}${y}`} d={`M${x - s} ${y}l5 10h-10Z`} fill={y === 10 || y === 20 ? p[2] : p[1]} />; }),
  // ягасури, оперение стрел
  (p) => grid([0, 10, 20, 30], [-20, 0, 20, 40], (x, y) => { const o = x % 20 ? 10 : 0; return <path key={`${x}${y}`} d={`M${x} ${y + o}l5 5 5-5v10l-5 5-5-5Z`} fill={x % 20 ? p[2] : p[1]} />; }),
  // сакура
  (p) => <>{petals(20, 20, 13, p[2])}<circle cx="20" cy="20" r="2.4" fill={p[3]} />{[[0, 0], [40, 0], [0, 40], [40, 40]].map(([x, y]) => <g key={`${x} ${y}`}>{petals(x, y, 9, p[1])}<circle cx={x} cy={y} r="1.8" fill={p[3]} /></g>)}</>,
];

export function Tile({ stage, n }: { stage: number; n: number }) {
  const set = PALETTES[(document.documentElement.dataset.color as Palette) || 'sakura'] ?? PALETTES.sakura, p = set[stage % set.length];
  return <svg viewBox="0 0 40 40" class="tile-art" aria-hidden="true"><rect width="40" height="40" fill={p[0]} />{MOTIFS[n % MOTIFS.length](p)}</svg>;
}

const FACE = 'M62 15c22 0 36 13 36 30S84 73 62 73 26 62 26 45s14-30 36-30Z', BODY = 'M42 64C28 76 24 100 32 112c2 3 58 3 60 0 8-12 4-36-10-48Z', EARS = 'M30 34 31 7c0-4 4-5 7-2l15 12M94 34 93 7c0-4-4-5-7-2L71 17';
/** Моти: белая кошка с рыжим и тёмным пятном. wear: надетые вещи, одной из них может быть окрас. */
export function Cat({ mood = 'ok', size = 120, wear = [] }: { mood?: 'ok' | 'happy' | 'sad'; size?: number; wear?: string[] }) {
  const clip = useId(), skin = SKINS[wear.find((id) => id in SKINS) ?? ''], on = wear.filter((id) => !(id in SKINS));
  const look = skin && { '--fur': skin.c[0], '--pa': skin.c[1], '--ear': skin.c[2], ...(skin.eye ? { '--eye': skin.eye } : {}) };
  const art = (part: string, d: string) => skin?.art && <><clipPath id={clip + part}><path d={d} /></clipPath><g clip-path={`url(#${clip + part})`}>{skin.art()}</g><path d={d} class="cat-line" fill="none" /></>;
  return (
    <svg viewBox="0 -14 124 130" width={size} height={size} class={`cat ${mood}`} style={look as any} aria-hidden="true">
      {on.map((id) => UNDER[id] && <g key={id}>{UNDER[id]()}</g>)}
      <path d="M88 104c20 2 28-10 24-24-2-7-9-7-9-1 1 9-5 14-16 13Z" class="cat-tail cat-a cat-line" />
      <path d={BODY} class="cat-body cat-line" />
      {skin ? art('b', BODY) : <path d="M78 66c12 8 17 24 15 40-8 0-14-8-15-18Z" class="cat-b" />}
      <path d="M52 92v18M72 92v18" class="cat-line" fill="none" />
      <path d={EARS} class="cat-body cat-line" />
      {art('e', EARS)}
      <path d="M35 25l1-13 9 8ZM89 25l-1-13-9 8Z" class="cat-ear" />
      <path d={FACE} class="cat-body cat-line" />
      {skin ? art('f', FACE) : <><path d="M57 15.200C38 16.500 27 28 26.200 43c10 1 22-4 27-12 3-5 4.500-10 3.800-15.800Z" class="cat-a" /><path d="M75 16.800c12 3.800 21 12.200 22.600 23-8 0-15-3-19-9-3-4-4-9-3.600-14Z" class="cat-b" /></>}
      {mood === 'happy' ? <path d="M43 47c2-6 10-6 12 0M69 47c2-6 10-6 12 0" class="cat-eye" />
        : <><ellipse cx="49" cy="46" rx="4.200" ry="5" class="cat-dot" /><ellipse cx="75" cy="46" rx="4.200" ry="5" class="cat-dot" /><circle cx="50.500" cy="44" r="1.500" fill="#fff" /><circle cx="76.500" cy="44" r="1.500" fill="#fff" /></>}
      {mood === 'sad' && <path d="M43 37l8-3M81 37l-8-3" class="cat-eye" />}
      <circle cx="39" cy="56" r="4.500" class="cat-cheek" /><circle cx="85" cy="56" r="4.500" class="cat-cheek" />
      <path d="M59 53h6l-3 3.500Z" fill="#e8718f" /><path d={mood === 'sad' ? 'M57 63c2-3 8-3 10 0' : 'M62 56.500c0 5-7 6-8 2M62 56.500c0 5 7 6 8 2'} class="cat-eye thin" />
      <path d="M22 50l10 1M21 58l11-1M102 50l-10 1M103 58l-11-1" class="cat-eye thin" opacity=".45" />
      {LAYERS.flatMap((s) => on.filter((id) => itemById.get(id)?.slot === s)).map((id) => WEAR[id] && <g key={id}>{WEAR[id]()}</g>)}
    </svg>
  );
}
/** В каком порядке вещи ложатся друг на друга: ранец под шарфом, маска поверх шапки. */
const LAYERS: Slot[] = ['back', 'feet', 'neck', 'head', 'eyes', 'pet', 'paw'];

/** Сундук. Краски: стенка, доска, оковка, замок. */
const WOOD: Record<Kind, [string, string, string, string]> = { wood: ['#b8783f', '#d69a5a', '#7a4a1f', '#f2c14e'], red: ['#8f1526', '#c8283c', '#2b1620', '#f2c14e'], gold: ['#d9981a', '#f7cf55', '#a8700f', '#d8392b'] };
export function Chest({ kind, size = 64, open }: { kind: Kind; size?: number; open?: boolean }) {
  const [side, front, trim, lock] = WOOD[kind];
  // На лаковом сундуке золотая роспись: сакура и ветка. На золотом волны.
  const paint = (y: number) => kind === 'red' ? <g>{[16, 44].map((x) => <g key={x}>{petals(x, y, 5.500, '#f7cf55')}<circle cx={x} cy={y} r="1.200" fill="#8f1526" /></g>)}<path d={`M21 ${y + 3}c5 2 8-4 13-1`} stroke="#f7cf55" stroke-width="1.200" fill="none" /></g>
    : kind === 'gold' ? <path d={`M8 ${y + 5}c4-6 8-6 11 0 3-6 8-6 11 0 3-6 8-6 11 0 3-6 8-6 11 0`} stroke="#fff3c2" stroke-width="1.700" fill="none" /> : null;
  return <svg viewBox="0 0 60 56" width={size} height={size * 0.93} class={`box-art ${open ? 'open' : ''}`} aria-hidden="true">
    {open && <ellipse cx="30" cy="26" rx="24" ry="9" fill="#fff6c9" />}
    <rect x="4" y="25" width="52" height="27" rx="4" fill={side} /><rect x="7" y="27" width="46" height="22" rx="2" fill={front} />{paint(39)}
    {kind === 'wood' && <path d="M8 38h44" stroke="#a8682f" stroke-width="1.500" />}
    <path d="M13 25v27M47 25v27" stroke={trim} stroke-width="3" opacity={kind === 'red' ? 0 : 1} />
    <g class="lid"><path d="M4 27V18C4 9 10 5 18 5h24c8 0 14 4 14 13v9Z" fill={side} /><path d="M7 24v-5c0-7 5-11 12-11h22c7 0 12 4 12 11v5Z" fill={front} />{paint(15)}
      <path d="M13 8v18M47 8v18" stroke={trim} stroke-width="3" opacity={kind === 'red' ? 0 : 1} /><rect x="4" y="23" width="52" height="4" fill={trim} />
      <rect x="25" y="20" width="10" height="13" rx="3" fill={lock} stroke={trim} stroke-width="1.500" /><circle cx="30" cy="26" r="2" fill={kind === 'gold' ? '#fff3c2' : trim} /></g>
  </svg>;
}

const PATHS: Record<string, JSX.Element> = {
  path: <path d="M4 20c0-5 4-5 8-5s8 0 8-5-4-5-8-5H9M12 2 9 5l3 3" />,
  practice: <><path d="M20 11a8 8 0 1 0-2.3 6" /><path d="M20 5v6h-6" /></>,
  book: <path d="M12 6c-2-1.5-5-2-8-2v14c3 0 6 .5 8 2 2-1.500 5-2 8-2V4c-3 0-6 .5-8 2Zm0 0v14" />,
  user: <><circle cx="12" cy="8" r="4" /><path d="M4 21c0-4.500 3.500-7 8-7s8 2.500 8 7" /></>,
  sound: <><path d="M4 9v6h4l5 4V5L8 9Z" /><path d="M16.500 8.500a5 5 0 0 1 0 7M19 6a8.500 8.500 0 0 1 0 12" /></>,
  slow: <><path d="M3 17h14a4 4 0 0 0 4-4v-1a2 2 0 0 0-4 0v1" /><path d="M5 17a6 6 0 0 1 12 0M7 17v2M14 17v2" /></>,
  mic: <><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" /></>,
  close: <path d="M6 6l12 12M18 6 6 18" />,
  check: <path d="M5 13l4 4L19 7" />,
  lock: <><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></>,
  words1: <><rect x="4" y="5" width="12" height="9" rx="2" /><path d="M8 18h10a2 2 0 0 0 2-2V9" /></>,
  words2: <><rect x="4" y="5" width="12" height="9" rx="2" /><path d="M10 7.500v4M8 9.500h4M8 18h10a2 2 0 0 0 2-2V9" /></>,
  grammar: <path d="M5 5h14M5 10h9M5 15h14M5 20h6" />,
  phrases: <path d="M4 5h16v11H11l-5 4v-4H4Z" />,
  dialogue: <path d="M3 4h12v8H8l-3 3v-3H3ZM17 9h4v8h-2v3l-3-3h-6v-2" />,
  final: <path d="M13 2 5 14h6l-1 8 8-12h-6Z" />,
  kanji: <path d="M4 6h16M12 3v18M12 8C10 13 7 16 3.500 18M12 8c2 5 5 8 8.500 10M8.500 16h7" />,
  pen: <path d="M4 20l1-5L16 4l4 4L9 19Zm9-13 4 4" />,
  star: <path d="m12 3 2.700 5.800 6.300.8-4.600 4.300 1.200 6.200L12 17l-5.600 3.100 1.200-6.200L3 9.600l6.300-.8Z" />,
  back: <path d="M15 5l-7 7 7 7" />,
  play: <path d="M7 4l13 8-13 8Z" />,
  stop: <rect x="6" y="6" width="12" height="12" rx="2" />,
  down: <path d="M12 4v11m-5-5 5 5 5-5M5 20h14" />,
  map: <><path d="M12 21c-4-5-6-8-6-11a6 6 0 0 1 12 0c0 3-2 6-6 11Z" /><circle cx="12" cy="10" r="2" /></>,
  gear: <><circle cx="12" cy="12" r="3.200" /><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.600 5.600l2.100 2.100M16.300 16.300l2.100 2.100M18.400 5.600l-2.100 2.100M7.700 16.300l-2.100 2.100" /></>,
  trophy: <><path d="M7 4h10v6a5 5 0 0 1-10 0ZM12 15v4M8 20h8" /><path d="M7 6H4c0 3 1 5 3 5M17 6h3c0 3-1 5-3 5" /></>,
  shirt: <path d="M8 4 3 7l2 4 2-1v10h10V10l2 1 2-4-5-3a4 4 0 0 1-8 0Z" />,
  puzzle: <path d="M4 8h4.500a2.500 2.500 0 1 1 5 0H18v4.500a2.500 2.500 0 1 1 0 5V21H4Z" />,
  shuffle: <path d="M3 7h4c5 0 5 10 10 10h4M3 17h4c2 0 3-1.500 4-3.500M13 10.500C14 8.500 15 7 17 7h4M18 4l3 3-3 3M18 14l3 3-3 3" />,
  snow: <path d="M12 3v18M4 7.500l16 9M20 7.500l-16 9M9.500 4.500 12 7l2.500-2.500M9.500 19.500 12 17l2.500 2.500" />,
  gift: <><rect x="4" y="9" width="16" height="11" rx="1.500" /><path d="M3 9h18M12 9v11M12 9C9 9 7 8 7 6s3-3 5 3c2-6 5-5 5-3s-2 3-5 3Z" /></>,
};
export const Icon = ({ name, size = 22 }: { name: string; size?: number }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} class="icon" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">{PATHS[name]}</svg>
);
/** Рыбка-тайяки: ими Моти платит за наряды. */
export const Fish = ({ size = 22 }: { size?: number }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} class="icon" aria-hidden="true"><path d="M2 12c2.500-5.500 10-7 14.500-2.500L22 6c.6 4 .6 8 0 12l-5.500-3.500C12 19 4.500 17.500 2 12Z" fill="#f0a64f" stroke="#b9702c" stroke-width="1.300" stroke-linejoin="round" /><circle cx="6.500" cy="11" r="1.200" fill="#5b3414" /><path d="M10 9c1.300 2 1.300 4 0 6M13.500 9.200c1.200 1.800 1.200 3.800 0 5.600" fill="none" stroke="#b9702c" stroke-width="1.200" stroke-linecap="round" /></svg>
);
export const Heart = ({ full = true }: { full?: boolean }) => (
  <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M12 21C5 15.500 2.500 12 2.500 8.200 2.500 5.300 4.700 3.500 7 3.500c2 0 3.800 1 5 3 1.200-2 3-3 5-3 2.300 0 4.500 1.800 4.500 4.700C21.500 12 19 15.500 12 21Z" fill={full ? '#d2452d' : 'none'} stroke="#d2452d" stroke-width="1.800" /></svg>
);
export const Flame = ({ on }: { on: boolean }) => (
  <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M12 2c1 4 6 6 6 12a6 6 0 0 1-12 0c0-3 2-4 2-7 2 1 3 2 3 4 1-2 2-5 1-9Z" fill={on ? '#f08a24' : 'var(--line)'} /><path d="M12 20a3 3 0 0 1-3-3c0-2 2-3 3-5 1 2 3 3 3 5a3 3 0 0 1-3 3Z" fill={on ? '#f2c94c' : 'var(--soft)'} /></svg>
);
export function Ring({ value, size = 22, width = 3.500 }: { value: number; size?: number; width?: number }) {
  const r = (size - width) / 2, c = 2 * Math.PI * r, v = Math.max(0, Math.min(1, value));
  return (
    <svg width={size} height={size} class="ring" aria-hidden="true">
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--line)" stroke-width={width} />
      {v > 0 && <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--green)" stroke-width={width} stroke-linecap="round" stroke-dasharray={`${c * v} ${c}`} transform={`rotate(-90 ${size / 2} ${size / 2})`} />}
    </svg>
  );
}
