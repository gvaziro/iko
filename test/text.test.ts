import { describe, expect, it } from 'vitest';
import { romaji, markup, ruby } from '../shared/jp.js';
import { check, heard, toKana } from '../src/lib/text';
import { explain, marks } from '../src/lib/explain';

const ans = (...a: string[]) => a;
const v = (input: string, answers: string[], strict = false) => { const r = check(input, answers, strict); return r.ok ? r.note ?? 'ok' : 'no'; };

describe('ввод латиницей', () => {
  it('превращается в хирагану по мере набора', () => {
    expect(romaji('gakkou')).toBe('がっこう');
    expect(romaji('onnanohito')).toBe('おんなのひと');
    expect(romaji('shinkansen', true)).toBe('しんかんせん');
    expect(romaji('kin\'en', true)).toBe('きんえん');
    expect(romaji('ko-hi-')).toBe('こーひー');
    expect(romaji('gyuunyuu')).toBe('ぎゅうにゅう');
  });
  it('последняя n ждёт продолжения', () => { expect(romaji('hon')).toBe('ほn'); expect(romaji('hon', true)).toBe('ほん'); });
});

describe('разметка', () => {
  it('чтение раскладывается по иероглифам', () => {
    expect(markup('食べ物', 'たべもの')).toBe('食[た]べ物[もの]');
    expect(markup('引っ越し', 'ひっこし')).toBe('引[ひ]っ越[こ]し');
    expect(markup('コーヒー', 'コーヒー')).toBe('コーヒー');
    expect(markup('食べ物', 'のみもの')).toBeNull();
  });
  it('фуригана стоит над своими знаками', () => expect(ruby('食[た]べ物[もの]')).toEqual([{ t: '食', r: 'た' }, { t: 'べ' }, { t: '物', r: 'もの' }]));
});

describe('проверка ответа', () => {
  const tea = ans('お茶[ちゃ] を 飲[の]みます。');
  it('принимает кану, иероглифы и их смесь', () => {
    for (const s of ['おちゃをのみます', 'お茶を飲みます。', 'おちゃを飲みます', 'ocha wo nomimasu', 'オチャヲノミマス']) expect(v(s, tea)).toBe('ok');
  });
  it('частицы は и へ можно записать на слух, с напоминанием', () => {
    expect(v('わたしわがくせいです', ans('私[わたし] は 学生[がくせい] です。'))).toBe('spell');
    expect(v('えきえいきます', ans('駅[えき] へ 行[い]きます。'))).toBe('spell');
  });
  it('долгота записана иначе, но слышится так же', () => expect(v('とおきょう', ans('東京[とうきょう]'))).toBe('spell'));
  it('короткий гласный вместо долгого это другое слово', () => { expect(v('おばさん', ans('おばあさん'))).toBe('no'); expect(v('がこう', ans('学校[がっこう]'))).toBe('no'); });
  it('«я» можно опустить', () => expect(v('がくせいです', ans('私[わたし] は 学生[がくせい] です。'))).toBe('ok'));
  it('другой порядок до сказуемого верен', () => expect(v('でんしゃでえきにいきます', ans('駅[えき] に 電車[でんしゃ] で 行[い]きます。'))).toBe('order'));
  it('чужая частица это ошибка', () => { expect(v('おちゃがのみます', tea)).toBe('no'); expect(v('がっこうでいきます', ans('学校[がっこう] に 行[い]きます。'))).toBe('no'); });
  it('простая речь вместо вежливой верна с пометкой', () => {
    expect(v('おちゃをのむ', tea)).toBe('style');
    expect(v('のみました', ans('飲[の]んだ。'))).toBe('style');
    expect(v('いまたべてる', ans('今[いま] 食[た]べて います。'))).toBe('style');
  });
  it('время перепутать нельзя', () => { expect(v('おちゃをのみました', tea)).toBe('no'); expect(v('おちゃをのまない', tea)).toBe('no'); });
  it('описка в длинной фразе прощается только внутри слова', () => {
    const a = ans('日曜日[にちようび] に 図書館[としょかん] で 勉強[べんきょう] しました。');
    expect(v('にちようびにとしょかんでべんきゅうしました', a)).toBe('typo');
    expect(v('にちようびにとしょかんにべんきょうしました', a)).toBe('no');
  });
  it('строгая проверка не знает снисхождения', () => expect(v('のむ', ans('飲[の]みます'), true)).toBe('no'));
  it('показывает ближайший вариант', () => expect(check('はい、だいじょぶです', ans('いいえ、 結構[けっこう] です。', 'はい、 大丈夫[だいじょうぶ] です。')).best).toContain('大丈夫'));
});

describe('речь', () => {
  it('телефон вернул иероглифы', () => expect(heard('お茶を飲みます', 'お茶[ちゃ] を 飲[の]みます。').score).toBe(1));
  it('и кану', () => expect(heard('おちゃをのみます', 'お茶[ちゃ] を 飲[の]みます。').score).toBe(1));
  it('чужая фраза не засчитана', () => expect(heard('今日は寒いですね', 'お茶[ちゃ] を 飲[の]みます。').score).toBeLessThan(0.4));
  it('чтения берутся из словаря курса', () => expect(toKana('日本語')).toBe('にほんご'));
});

describe('разбор ошибки', () => {
  const why = (g: string, r: string) => explain(g, r)?.text ?? '';
  it('частица с глаголом', () => {
    expect(why('でんしゃをのります', '電車[でんしゃ] に 乗[の]ります。')).toContain('乗る');
    expect(why('ねこをすきです', '猫[ねこ] が 好[す]き です。')).toContain('нравится');
    expect(why('こうえんにあそびます', '公園[こうえん] で 遊[あそ]びます。')).toContain('で');
  });
  it('не хватает частицы', () => expect(why('おちゃのみます', 'お茶[ちゃ] を 飲[の]みます。')).toContain('を'));
  it('чужая группа глагола', () => expect(why('たべって', '食[た]べて')).toContain('вторая группа'));
  it('потерянная пауза и чёрточки', () => { expect(why('がこう', '学校[がっこう]')).toContain('っ'); expect(why('かくせい', '学生[がくせい]')).toContain('чёрточк'); });
  it('верные куски отмечены', () => expect(marks('おちゃがのみます', 'お茶[ちゃ] を 飲[の]みます。')!.map((m) => m.ok)).toEqual([true, false, true]));
  it('о непохожем ответе молчит', () => expect(explain('さむいですね', '新幹線[しんかんせん] の 切符[きっぷ] を 二枚[にまい] ください。')).toBeNull());
});
