import data from '../generated/course.json';
import type { FormId, Item, KanaRow, Kanji, Outfit, Pack, Sign, SoundSet, Stage, Stop, Story, Talk, Unit, Word } from './types';

export type Verb = { dict: string; ru: string; unit: string; k: 'v' | 'i' | 'na'; forms: FormId[]; g?: 1 | 2 | 3 | 4 };
export const course = data as unknown as { stages: Stage[]; packs: Pack[]; talks: Talk[]; trip: Stop[]; wardrobe: { sets: Outfit[]; items: Item[]; says: { ja: string; ru: string }[] }; kana: KanaRow[]; verbs: Verb[]; properRu: string[]; sounds: SoundSet[]; stories: Story[] };
export const units: Unit[] = course.stages.flatMap((s) => s.units);
export const packs: Pack[] = course.packs;
export const unitIndex = new Map(units.map((u, i) => [u.id, i]));
export const unitById = new Map(units.map((u) => [u.id, u]));
export const packById = new Map(packs.map((k) => [k.id, k]));

/** Откуда слово: из темы курса или из набора. */
export type Place = Unit | Pack;
export const isPack = (x: Place): x is Pack => 'group' in x;
export const wordById = new Map<string, { word: Word; place: Place }>();
for (const place of [...units, ...packs]) for (const w of place.words) wordById.set(w.id, { word: w, place });
export const kanjiBy = new Map<string, { kanji: Kanji; unit: Unit }>();
for (const unit of units) for (const kanji of unit.kanji) kanjiBy.set(kanji.k, { kanji, unit });
export const signBy = new Map<string, { sign: Sign; row: KanaRow }>();
for (const row of course.kana) for (const sign of row.signs) signBy.set(sign.k, { sign, row });
export const stageOf = (u: Unit) => course.stages.find((s) => s.units.includes(u))!;
