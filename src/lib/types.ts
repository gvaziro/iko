/** Японский текст везде с разметкой: «食[た]べ物[もの] が ある». Чтение в скобках, пробел между словами, см. shared/jp.js. */
export type Ja = string;
export type Pair = { ja: Ja; ru: string };
/** k: глагол, い-прилагательное, な-прилагательное, существительное с する. p: после какой моры падает тон, 0 значит не падает. at: где в примере стоит само слово (начало и длина). */
export type Word = { id: string; ja: Ja[]; ru: string[]; note?: string; k?: 'v' | 'i' | 'na' | 's'; p?: number; ex?: Pair & { at: [number, number] } };
/** Иероглиф темы: онные чтения катаканой, кунные хираганой, words: слова, в которых он живёт. */
export type Kanji = { k: string; ru: string; on: string[]; kun: string[]; hint: string; words: Pair[] };
export type Sign = { k: string; r: string; hint?: string };
/** Вещь Моти. cost: цена, у особых вещей 0. set: из какого набора. Особые вещи дают за набор целиком (prize), за награду (ach) или за задания месяца (month). */
export type Item = { id: string; slot: Slot; ja: string; ru: string; rarity: 1 | 2 | 3 | 4; cost: number; set?: string; prize?: string; ach?: string; month?: number };
export type Outfit = { id: string; ja: string; ru: string };
export type KanaRow = { id: string; title: string; set: 'hira' | 'kata'; signs: Sign[] };
/** Тематический набор слов вне основного пути. after: тема, после которой он по силам. */
export type Pack = { id: string; group: string; title: Ja; ru: string; icon: string; after: string; words: Word[] };
/** Рассказ на время: secs это длина трёх кругов. */
export type Talk = { id: string; title: Ja; ru: string; icon: string; after: string; secs: number[]; points: Pair[]; useful: Pair[] };
/** Остановка на дороге кошки домой. km: сколько очков нужно, чтобы до неё дойти. */
export type Stop = { id: string; name: Ja; ru: string; km: number; scene: string; ja: Ja; tr: string; fact: string };
export type Phrase = { id: string; ja: Ja[]; ru: string };
/** also: что ещё верно, если вписывать самой. Среди вариантов этого нет. */
export type Drill = { id: string; text: Ja; options: Ja[]; ru: string; hint?: Ja; also?: Ja[] };
export type Line = Pair & { who: string };
/** Перевод слов текста: ключ без чтений и знаков, значение: перевод и карточка курса. */
export type Dict = Record<string, [string, string?]>;
export type Unit = {
  id: string; title: Ja; ru: string; icon: string; goal: string;
  words: Word[]; kanji: Kanji[]; phrases: Phrase[]; drills: Drill[];
  tip: { title: string; body: string[] };
  dialogue: { title: string; lines: Line[] };
  quiz: { q: string; options: string[] }[];
  dict: Dict;
};
/** packs: наборы, слова которых встречаются в рассказе. У глав истории про кошку их нет. */
export type Story = { id: string; packs?: string[]; title: Ja; ru: string; after: string; icon: string; lines: Pair[]; quiz: { q: string; options: string[] }[]; dict: Dict };
export type Stage = { id: string; title: string; level: string; goal: string; units: Unit[] };
export type SoundSet = { id: string; title: string; hint: string; pairs: [Ja, string, Ja, string][] };

/** Карточка интервального повторения (FSRS), поля сокращены ради размера синхронизации. */
export type Card = { due: number; s: number; d: number; r: number; l: number; st: number; lr: number };
/** xp: километры пути. grains: рыбки за занятия. combo: самая длинная цепочка верных ответов. read, verbs, words, kanji: прочитанные тексты, тренировки форм, новые слова и знаки. */
export type DayStats = { xp: number; ms: number; lessons: number; reviews: number; speak: number; perfect: number; grains: number; combo: number; read: number; verbs: number; words: number; kanji: number };
export type Palette = 'sakura' | 'ai' | 'fuji' | 'matcha' | 'momo';
export type Slot = 'skin' | 'head' | 'eyes' | 'neck' | 'back' | 'paw' | 'feet' | 'pet';
/** all: чтения над всеми иероглифами. smart: прячутся у слов, которые уже прочно выучены. off: без чтений. */
export type Furi = 'all' | 'smart' | 'off';
export type Settings = {
  t: number; goalMin: number; hearts: boolean; speak: boolean;
  sounds: boolean; theme: 'auto' | 'light' | 'dark'; onboarded: boolean;
  color: Palette; wear: Partial<Record<Slot, string>>;
  quick: boolean; // после верного ответа сразу дальше
  furi: Furi;
  write: boolean; // писать иероглифы от руки
  wish?: string; // вещь, на которую ученица копит
};
/** Слово, которое ученица записала сама. ctx: предложение, из которого оно взято. */
export type Own = { ja: Ja; ru: string; ctx?: Ja; t: number; del?: boolean };
export type Progress = {
  v: 1; epoch: number;
  cards: Record<string, Card>;
  lessons: Record<string, { n: number; best: number; t: number }>;
  days: Record<string, Record<string, Partial<DayStats>>>;
  skipped: Record<string, number>;
  ach: Record<string, number>;
  own: Record<string, Own>;
  /** Рыбки помимо уроков: награды с плюсом, покупки с минусом. Ключ говорит за что, поэтому дважды не начислится. */
  ledger: Record<string, number>;
  quest: { day: string; ids: string[] };
  settings: Settings;
};

export type FormId = 'masu' | 'te' | 'nai' | 'ta' | 'tai' | 'pot' | 'vol' | 'ba' | 'pass' | 'caus' | 'kunai' | 'katta' | 'kute' | 'ku';
export type LessonKind = 'words1' | 'words2' | 'kanji' | 'grammar' | 'phrases' | 'dialogue' | 'final';

type Base = { key: string; card?: string; again?: boolean };
export type Dir = 'ja-ru' | 'ru-ja' | 'audio-ru' | 'ja-ja' | 'audio-ja';
export type Exercise = Base & (
  | { t: 'intro'; word: Word; skippable?: boolean }
  | { t: 'kanji'; kanji: Kanji }
  | { t: 'sign'; sign: Sign }
  | { t: 'write'; char: string; ru: string; read: string; say: Ja; guided: boolean }
  | { t: 'tip'; unit: Unit }
  /** read у type: нужно прочитать японское слово, здесь его перевод. raw: без чтений над иероглифами, иначе ответ виден. big: вариантов по одному знаку. latin: варианты латиницей. */
  | { t: 'choice'; dir: Dir; label?: string; prompt: string; say: Ja; answer: string; options: string[]; raw?: boolean; big?: boolean; latin?: boolean }
  | { t: 'match'; pairs: Pair[]; raw?: boolean }
  | { t: 'type'; prompt: string; answers: Ja[]; strict?: boolean; read?: string; say?: Ja }
  | { t: 'dictation'; answers: Ja[]; ru: string }
  | { t: 'build'; dir: 'ru-ja' | 'audio-ja' | 'ja-ru'; prompt: string; say: Ja; answers: string[]; tiles: string[] }
  | { t: 'gap'; text: Ja; ru: string; hint?: string; options: Ja[]; answer: Ja; also?: Ja[]; typed: boolean; label: string; say: Ja; mean?: Record<string, string>; verb?: { dict: Ja; form: FormId } }
  | { t: 'speak'; ja: Ja; ru: string }
  | { t: 'story'; unit: Unit }
  | { t: 'read'; story: Story }
  | { t: 'role'; unit: Unit; who: string; round: number }
  | { t: 'talk'; talk: Talk }
  | { t: 'quiz'; q: string; answer: string; options: string[]; unit?: Unit; story?: Story }
  | { t: 'reply'; before: Line[]; line: Line; options: Ja[] }
  | { t: 'speed'; items: { ja: Ja; ru: string; wrong: string[]; card: string }[] }
);
