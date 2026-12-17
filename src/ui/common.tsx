import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { canSay, play } from '../lib/audio';
import { Icon } from './art';
import { Ja } from './ja';

export function Say({ text, big, slow, label }: { text: string; big?: boolean; slow?: boolean; label?: string }) {
  const [on, setOn] = useState(false);
  const alive = useRef(true);
  useEffect(() => () => { alive.current = false; }, []);
  if (!canSay(text)) return null; // своё слово без записи, а японского голоса на устройстве нет
  const go = async (e: Event) => {
    e.stopPropagation();
    setOn(true);
    const ok = await play(text, { slow });
    if (alive.current) setOn(false);
    if (!ok) toast('Нет звука: файл не загрузился, а японского голоса на устройстве нет');
  };
  return <button type="button" class={`say ${big ? 'big' : ''} ${on ? 'on' : ''}`} onClick={go} aria-label={label ?? (slow ? 'Послушать медленно' : 'Послушать')}><Icon name={slow ? 'slow' : 'sound'} size={big ? 34 : 20} /></button>;
}

/** Мини-разметка подсказок: **жирный** и {японский с озвучкой}. */
export function Rich({ text }: { text: string }) {
  return <>{text.split(/(\*\*[^*]+\*\*|\{[^}]+\})/).map((part, i) => {
    if (part.startsWith('**')) return <b key={i}>{part.slice(2, -2)}</b>;
    if (part.startsWith('{')) { const t = part.slice(1, -1); return <button type="button" key={i} class="ja-chip" onClick={() => void play(t)}><Ja m={t} /></button>; }
    return part;
  })}</>;
}

export function TipBody({ body }: { body: string[] }) {
  const out: ComponentChildren[] = [];
  for (let i = 0; i < body.length; i++) {
    const line = body[i];
    if (line.startsWith('- ')) {
      const items: string[] = [];
      while (body[i]?.startsWith('- ')) items.push(body[i++].slice(2));
      i--;
      out.push(<ul key={i}>{items.map((t) => <li key={t}><Rich text={t} /></li>)}</ul>);
    } else if (line.includes(' | ')) {
      const rows: string[][] = [];
      while (body[i]?.includes(' | ')) rows.push(body[i++].split(' | ').map((c) => c.trim()));
      i--;
      out.push(<div class="table-wrap" key={i}><table><tbody>{rows.map((r) => <tr key={r.join()}>{r.map((c, j) => <td key={j}><Rich text={c} /></td>)}</tr>)}</tbody></table></div>);
    } else out.push(<p key={i}><Rich text={line} /></p>);
  }
  return <div class="tip">{out}</div>;
}

let show: ((m: string) => void) | null = null;
export const toast = (m: string) => show?.(m);
export function Toasts() {
  const [m, setM] = useState('');
  useEffect(() => { let t = 0; show = (x) => { setM(x); clearTimeout(t); t = window.setTimeout(() => setM(''), 3500); }; return () => { show = null; }; }, []);
  return <div class={`toast ${m ? 'on' : ''}`} role="status">{m}</div>;
}

export function Dialog({ onClose, children, label }: { onClose: () => void; children: ComponentChildren; label: string }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  return <dialog ref={ref} class="dialog" aria-label={label} onClose={onClose} onClick={(e) => { if (e.target === ref.current) ref.current?.close(); }}><div class="dialog-in">{children}</div></dialog>;
}

export const Strength = ({ n }: { n: number }) => <span class={`str s${n}`} role="img" aria-label={`Прочность ${n} из 4`}>{[1, 2, 3, 4].map((i) => <i key={i} class={i <= n ? 'on' : ''} />)}</span>;

export const plural = (n: number, one: string, few: string, many: string) => {
  const a = n % 10, b = n % 100;
  return a === 1 && b !== 11 ? one : a >= 2 && a <= 4 && (b < 12 || b > 14) ? few : many;
};
export const days = (n: number) => `${n} ${plural(n, 'день', 'дня', 'дней')}`;
export const wordsN = (n: number) => `${n} ${plural(n, 'слово', 'слова', 'слов')}`;
