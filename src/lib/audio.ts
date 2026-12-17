import { audioKey, VOICE } from '../../shared/hash.js';
import { bare, tight } from '../../shared/jp.js';
import { units } from './course';
import { allAudioOf, kanaAudio, packAudio, soundAudio, storyAudio, talkAudio, tripAudio, wardrobeAudio } from './lesson';
import { verbAudio } from './verbs';

/** Запись ищем по тексту с чтениями: одно и то же слово иероглифами может звучать по-разному. */
const url = (text: string) => `/a/${audioKey(tight(text))}.mp3`;
const CACHE = `iko-audio-v${VOICE}`, VER = `?v=${VOICE}`;

// Один элемент на всё приложение: iOS разрешает звук только тому, который запустили касанием.
const el = new Audio();
let unlocked = false;
let token = 0;
let finish: (() => void) | null = null;

// Записи есть для всего курса, но не для слов, которые ученица добавила сама.
let all: Set<string> | null = null;
const recorded = () => (all ??= new Set([...units.flatMap(allAudioOf), ...soundAudio(), ...storyAudio(), ...tripAudio(), ...wardrobeAudio(), ...verbAudio(), ...packAudio(), ...talkAudio(), ...kanaAudio()].map(tight)));
export const canSay = (text: string) => !!text && (recorded().has(tight(text)) || !!deviceVoice());

const blobs = new Map<string, Promise<string>>();
function load(text: string): Promise<string> {
  const u = url(text);
  let b = blobs.get(u);
  if (!b) {
    b = fetch(u + VER).then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.blob(); }).then((x) => URL.createObjectURL(x));
    b.catch(() => blobs.delete(u));
    blobs.set(u, b);
    if (blobs.size > 80) { const [k, v] = blobs.entries().next().value!; blobs.delete(k); v.then(URL.revokeObjectURL, () => {}); }
  }
  return b;
}
export const preload = (texts: string[]) => texts.filter((t) => recorded().has(tight(t))).forEach((t) => void load(t).catch(() => {}));

export function unlockAudio() {
  if (unlocked) return;
  unlocked = true;
  el.src = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=';
  el.play().catch(() => { unlocked = false; });
}

export function stopAudio() {
  token++;
  el.pause();
  window.speechSynthesis?.cancel();
  finish?.();
  finish = null;
}

/** Голос устройства нужен только словам без записи: тем, что ученица добавила сама. Женский предпочтительнее. */
export function deviceVoice(): SpeechSynthesisVoice | undefined {
  const list = window.speechSynthesis?.getVoices().filter((v) => v.lang.toLowerCase().startsWith('ja')) ?? [];
  return list.find((v) => /kyoko|o-?ren|haruka|ayumi|sayaka|nanami|google/i.test(v.name)) ?? list[0];
}
window.speechSynthesis?.getVoices(); // список голосов подгружается асинхронно

function speakDevice(text: string, slow: boolean): Promise<void> {
  return new Promise((done) => {
    const v = deviceVoice();
    if (!v) return done();
    const u = new SpeechSynthesisUtterance(bare(text).replace(/#\d$/, ''));
    u.voice = v; u.lang = v.lang; u.rate = slow ? 0.65 : 0.95;
    u.onend = u.onerror = () => done();
    finish = done;
    speechSynthesis.speak(u);
    setTimeout(done, 3000 + text.length * 160); // onend иногда не приходит
  });
}

/** Проигрывает фразу и ждёт конца. Возвращает false, если звука нет совсем. */
export function play(text: string, opt: { slow?: boolean } = {}): Promise<boolean> {
  return (current = start(text, opt));
}
let current: Promise<unknown> = Promise.resolve();
/** Ждёт, пока договорит текущая фраза, даже если за это время её включили ещё раз. */
export async function silence() {
  let p;
  do { p = current; await p; } while (p !== current);
}
async function start(text: string, opt: { slow?: boolean }): Promise<boolean> {
  stopAudio();
  if (!text) return false;
  const mine = ++token;
  if (!recorded().has(tight(text)) && deviceVoice()) { await speakDevice(text, !!opt.slow); return true; }
  if (!recorded().has(tight(text))) return false;
  try {
    const src = await load(text);
    if (mine !== token) return true;
    el.src = src;
    el.preservesPitch = true;
    el.playbackRate = opt.slow ? 0.7 : 1;
    await new Promise<void>((done, fail) => {
      finish = done;
      el.onended = () => done();
      el.onerror = () => fail(new Error('audio'));
      el.play().catch(fail);
    });
    return true;
  } catch (e) {
    if (mine !== token) return true;
    if ((e as Error).name === 'NotAllowedError') return true; // браузер ждёт касания, кнопка звука на экране
    if (!deviceVoice()) return false;
    await speakDevice(text, !!opt.slow);
    return true;
  }
}

// ——— короткие сигналы ———
let ctx: AudioContext | null = null;
function tone(notes: [number, number, number][], type: OscillatorType = 'sine', vol = 0.12) {
  try {
    ctx ??= new AudioContext();
    void ctx.resume();
    for (const [f, at, len] of notes) {
      const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + at;
      o.type = type; o.frequency.value = f;
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.01); g.gain.exponentialRampToValueAtTime(0.001, t + len);
      o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + len);
    }
  } catch { /* без звука тоже можно */ }
}
export const fx = {
  /** combo: чем длиннее цепочка верных ответов, тем выше звук. */
  right: (combo = 0) => { const k = 2 ** (Math.min(combo, 12) / 12); tone([[660 * k, 0, 0.12], [988 * k, 0.09, 0.22]]); },
  coin: () => tone([[1319, 0, 0.08], [1760, 0.07, 0.25]], 'sine', 0.09),
  rattle: () => tone([0, 0.14, 0.28, 0.42].flatMap((t) => [[150, t, 0.06], [210, t + 0.05, 0.05]] as [number, number, number][]), 'triangle', 0.16),
  /** Сундук открылся. Чем реже вещь, тем длиннее и выше мелодия. */
  open: (rarity = 1) => tone([523, 659, 784, 1047, 1319, 1568].slice(0, 2 + rarity).map((f, i) => [f, i * 0.09, 0.3] as [number, number, number]).concat(rarity > 2 ? [[2093, 0.55, 0.7], [2637, 0.62, 0.8]] : []), 'sine', 0.1),
  meow: () => tone([[620, 0, 0.16], [880, 0.1, 0.2], [740, 0.24, 0.3]], 'triangle', 0.07),
  wrong: () => tone([[220, 0, 0.18], [175, 0.12, 0.25]], 'triangle'),
  done: () => tone([[523, 0, 0.18], [659, 0.12, 0.18], [784, 0.24, 0.18], [1047, 0.36, 0.4]]),
};

// ——— загрузка для занятий без сети ———
export const audioList = () => [...recorded()].map(url);
export async function audioReady(): Promise<{ have: number; all: number }> {
  const all = audioList();
  if (!('caches' in window)) return { have: 0, all: all.length };
  const keys = new Set((await (await caches.open(CACHE)).keys()).map((r) => new URL(r.url).pathname));
  return { have: all.filter((u) => keys.has(u)).length, all: all.length };
}
export async function downloadAudio(onProgress: (have: number, all: number) => void, signal: AbortSignal) {
  const c = await caches.open(CACHE);
  const all = audioList();
  const keys = new Set((await c.keys()).map((r) => new URL(r.url).pathname));
  const todo = all.filter((u) => !keys.has(u));
  let have = all.length - todo.length;
  onProgress(have, all.length);
  const worker = async () => {
    for (let u = todo.shift(); u && !signal.aborted; u = todo.shift()) {
      const r = await fetch(u + VER, { signal });
      if (!r.ok) throw new Error('Не удалось скачать звук');
      await c.put(u, r);
      onProgress(++have, all.length);
    }
  };
  await Promise.all(Array.from({ length: 6 }, worker));
}
