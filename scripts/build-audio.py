"""Озвучивает фразы курса женскими голосами VOICEVOX Nemo в public/a/*.mp3 и снимает схему тона слов в scripts/pitch.json.

Запуск: python -X utf8 scripts/build-audio.py <папка>
В папке лежат: vvm/n0.vvm, ort/**/voicevox_onnxruntime.dll (или .so, .dylib), dic/open_jtalk_dic_utf_8-1.11.
Нужны: ffmpeg в PATH, pip install numpy voicevox_core.
Готовые файлы не пересоздаются, лишние удаляются. Чтобы перезаписать всё, добавь --all. --check только сверяет чтения.

Каждую фразу движок сначала читает «про себя», и это чтение сверяется с фуриганой курса. Не совпало, значит слово
подаётся ему каной. Что не удалось исправить, попадает в scripts/audio-report.txt.
После полной перезаписи подними VOICE в shared/hash.js, иначе на телефонах останутся старые записи.
"""
import json, re, subprocess, sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "public" / "a"
VOICES = [10005, 10007, 10004, 10003, 10008]  # 女声1, 2, 3, 4, 5
LOUD = 0.1  # средняя громкость речи, чтобы записи не прыгали
JOBS = 4

SEG = re.compile(r"([\u4e00-\u9fff々〇ヶ0-9０-９A-Za-z]+)\[([^\]]+)\]")
VOWEL = {c: v for v, row in {"あ": "あかがさざただなはばぱまやらわゃぁ", "い": "いきぎしじちぢにひびぴみりぃ", "う": "うくぐすずつづぬふぶぷむゆるゅぅっ", "え": "えけげせぜてでねへべぺめれぇ", "お": "おこごそぞとどのほぼぽもよろをょぉ"}.items() for c in row}
TOPIC = {"は": "わ", "へ": "え", "では": "でわ", "には": "にわ", "とは": "とわ", "からは": "からわ", "までは": "までわ", "へは": "えわ", "のは": "のわ", "こんにちは": "こんにちわ", "こんばんは": "こんばんわ", "ではない": "でわない", "それでは": "それでわ", "または": "またわ", "あるいは": "あるいわ", "よりは": "よりわ", "としては": "としてわ"}


def bare(m): return re.sub(r"\[[^\]]*\]", "", m).replace(" ", "")
def kana(m): return SEG.sub(r"\2", m).replace(" ", "")
def hira(s): return "".join(chr(ord(c) - 96) if "ァ" <= c <= "ヶ" else c for c in s)


def sound(s):
    """Как это звучит: всё хираганой, долгота вторым гласным. Обе стороны сравнения проходят через это."""
    s = re.sub(r"[^ぁ-んゔー]", "", hira(s)).replace("いう", "ゆう"); out = ""
    for c in s:
        v = VOWEL.get(out[-1:])
        if c == "ー": c = v or ""
        elif c == "う" and v == "お": c = "お"
        elif c == "い" and v == "え": c = "え"
        out += {"を": "お", "ぢ": "じ", "づ": "ず"}.get(c, c)
    return out


def spoken(m):
    """Чтение из разметки: частицы は и へ звучат как わ и え."""
    out = ""
    for t in m.split():
        core = re.sub(r"[。、！？…「」『』〜]", "", kana(t)).replace("T", "ティー")
        out += core[:-1] + "わ" if len(core) > 2 and core.endswith(("ては", "んでは", "じつは")) else TOPIC.get(core, core)
    return sound(out)


def heard(q): return sound(re.sub(r"['/、_？?]", "", q.kana))


synth = None
def setup(folder):
    global synth
    from voicevox_core.blocking import Onnxruntime, OpenJtalk, Synthesizer, VoiceModelFile
    lib = next(p for p in Path(folder, "ort").rglob("*voicevox_onnxruntime*") if p.suffix in (".dll", ".so", ".dylib"))
    synth = Synthesizer(Onnxruntime.load_once(filename=str(lib)), OpenJtalk(str(Path(folder, "dic", "open_jtalk_dic_utf_8-1.11"))), acceleration_mode="CPU", cpu_num_threads=1)
    with VoiceModelFile.open(str(Path(folder, "vvm", "n0.vvm"))) as m: synth.load_voice_model(m)


def score(a, b):
    import difflib
    return difflib.SequenceMatcher(None, a, b, autojunk=False).ratio()


def query(m, voice):
    """Запрос к движку с проверенным чтением. Возвращает (запрос, совпало ли)."""
    want = spoken(m); ask = lambda text: synth.create_audio_query(text, voice)
    q = ask(bare(m)); got = heard(q)
    if got == want: return q, True
    # Одиночные знаки каны: は это «ха», а не частица.
    if " " not in m and len(want) <= 2 and "[" not in m:
        k = "".join(chr(ord(c) + 96) if "ぁ" <= c <= "ゖ" else c for c in hira(m))
        return synth.create_audio_query_from_kana(k + "'", voice), True
    parts = m.split(); best = (score(got, want), q)
    # Заменяем каной по одному слову: там, где движок ошибся, совпадение растёт.
    for i, t in enumerate(list(parts)):
        if "[" not in t: continue
        trial = [kana(x) if j == i else x for j, x in enumerate(parts)]
        q2 = ask("".join(bare(x) for x in trial)); s = score(heard(q2), want)
        if heard(q2) == want: return q2, True
        if s > best[0]: best = (s, q2); parts = trial
    for text in (kana(m), " ".join(kana(t) if "[" not in t else "".join(chr(ord(c) + 96) if "ぁ" <= c <= "ゖ" else c for c in kana(t)) for t in m.split()), "、".join(kana(t) for t in m.split())):
        q2 = ask(text); s = score(heard(q2), want)
        if heard(q2) == want: return q2, True
        if s > best[0]: best = (s, q2)
    return best[1], False


def encode(wav, path):
    import io, wave
    import numpy as np
    with wave.open(io.BytesIO(wav)) as w: rate, a = w.getframerate(), np.frombuffer(w.readframes(w.getnframes()), np.int16).astype(np.float32) / 32768
    talk = np.abs(a) > 0.02
    if talk.any(): a = a * (LOUD / np.sqrt((a[talk] ** 2).mean()))
    a = a * min(1, 0.97 / max(1e-6, np.abs(a).max()))
    tmp = path.with_suffix(".tmp")
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(rate), "-ac", "1", "-i", "-", "-af", "silenceremove=start_periods=1:start_threshold=-50dB,adelay=60,apad=pad_dur=0.12", "-ac", "1", "-b:a", "48k", "-f", "mp3", str(tmp)], input=a.astype(np.float32).tobytes(), check=True)
    tmp.replace(path)


def work(job):
    x, check = job; m, voice = x["text"], VOICES[x["voice"]]
    q, ok = query(m, voice)
    if not check:
        n = len(spoken(m))
        q.speed_scale = 0.8 if n <= 2 else 0.88 if n <= 6 else 0.94
        q.volume_scale = 1.0
        encode(synth.synthesis(q, voice), OUT / f"{x['key']}.mp3")
    return None if ok else f"{m}\tнужно {spoken(m)}\tвышло {heard(q)}"


def tone(m):
    """После какой моры падает тон. 0: не падает. None: движок не уверен или слово из нескольких частей."""
    q, ok = query(m, VOICES[0])
    if not ok or len(q.accent_phrases) != 1: return m, None
    n, at = len(q.accent_phrases[0].moras), q.accent_phrases[0].accent
    if at < n: return m, at
    # Падение после последнего слога слышно только на частице: 花が и 鼻が.
    g, ok = query(m + " が", VOICES[0])
    if not ok or len(g.accent_phrases) != 1: return m, None
    return m, 0 if g.accent_phrases[0].accent > n else n


def main():
    args = [a for a in sys.argv[1:] if not a.startswith("--")]; check = "--check" in sys.argv
    if not args: sys.exit(__doc__)
    folder, jobs = args[0], json.loads((ROOT / "scripts/audio-list.json").read_text("utf8"))
    OUT.mkdir(parents=True, exist_ok=True)
    if not check:
        keep = {x["key"] for x in jobs}
        for f in OUT.iterdir():
            if f.stem not in keep or f.suffix != ".mp3": f.unlink()
        if "--all" not in sys.argv: jobs = [x for x in jobs if not (OUT / f"{x['key']}.mp3").exists()]
    course = json.loads((ROOT / "src/generated/course.json").read_text("utf8"))
    words = sorted({w["ja"][0].replace("  ", " ") for p in [*(u for s in course["stages"] for u in s["units"]), *course["packs"]] for w in p["words"]})
    book = ROOT / "scripts/pitch.json"; have = json.loads(book.read_text("utf8")) if book.exists() else {}
    tight = lambda m: m.replace(" ", "").strip()
    bad = []
    with ProcessPoolExecutor(JOBS, initializer=setup, initargs=(folder,)) as pool:
        fresh = dict((tight(m), t) for m, t in pool.map(tone, [w for w in words if tight(w) not in have], chunksize=8))
        have = {tight(w): {**have, **fresh}[tight(w)] for w in words}
        book.write_text(json.dumps(have, ensure_ascii=False, indent=0), "utf8")
        print(f"тон: {sum(v is not None for v in have.values())} слов из {len(words)}", flush=True)
        for i, r in enumerate(pool.map(work, [(x, check) for x in jobs], chunksize=4)):
            if r: bad.append(r)
            if i % 200 == 199: print(f"{i + 1} из {len(jobs)}, чтение не совпало: {len(bad)}", flush=True)
    (ROOT / "scripts/audio-report.txt").write_text("\n".join(bad), "utf8")
    print(f"готово: {len(jobs)}, чтение не совпало: {len(bad)}")


if __name__ == "__main__": main()
