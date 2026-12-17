// Распознавание речи есть не везде (на iPhone его нет в установленном приложении),
// поэтому запасной путь: записать себя и сравнить с образцом на слух.
type Rec = { lang: string; interimResults: boolean; maxAlternatives: number; continuous: boolean; start(): void; stop(): void; abort(): void; onresult: (e: any) => void; onerror: (e: any) => void; onend: () => void };
const Ctor: (new () => Rec) | undefined = (window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition;

const ios = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
export const standalone = () => matchMedia('(display-mode: standalone)').matches || (navigator as any).standalone === true;
export const isIOS = ios;
let broken = false;
export const canRecognize = () => !!Ctor && !broken && !(ios && standalone());
export const canRecord = () => !!navigator.mediaDevices?.getUserMedia && 'MediaRecorder' in window;

export type Heard = { ok: true; texts: string[] } | { ok: false; why: 'silence' | 'denied' | 'unavailable' };
export function listen(onLive: (t: string) => void): { result: Promise<Heard>; stop: () => void } {
  const rec = new Ctor!();
  rec.lang = 'ja-JP'; rec.interimResults = true; rec.maxAlternatives = 4; rec.continuous = false;
  const result = new Promise<Heard>((done) => {
    let texts: string[] = [];
    rec.onresult = (e) => {
      const r = e.results[e.results.length - 1];
      texts = Array.from(r as ArrayLike<{ transcript: string }>, (x) => x.transcript);
      onLive(texts[0]);
      if (r.isFinal) done({ ok: true, texts });
    };
    rec.onerror = (e) => {
      if (e.error === 'not-allowed') return done({ ok: false, why: 'denied' });
      if (e.error === 'no-speech' || e.error === 'aborted') return done({ ok: false, why: 'silence' });
      broken = true; // сервис распознавания недоступен: дальше предлагаем запись
      done({ ok: false, why: 'unavailable' });
    };
    rec.onend = () => done(texts.length ? { ok: true, texts } : { ok: false, why: 'silence' });
    try { rec.start(); } catch { broken = true; done({ ok: false, why: 'unavailable' }); }
  });
  return { result, stop: () => rec.stop() };
}

export async function record(): Promise<{ stop: () => Promise<string> }> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const rec = new MediaRecorder(stream);
  const parts: Blob[] = [];
  rec.ondataavailable = (e) => parts.push(e.data);
  const ended = new Promise<string>((done) => { rec.onstop = () => { stream.getTracks().forEach((t) => t.stop()); done(URL.createObjectURL(new Blob(parts, { type: rec.mimeType }))); }; });
  rec.start();
  return { stop: () => { if (rec.state !== 'inactive') rec.stop(); return ended; } };
}
