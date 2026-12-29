// 規則讀題：用詞彙表比對，把問題轉成結構化查詢。沒有接上 AI、AI 失敗或額度用完時用這個。
// 它讀得懂的說法比模型少，但同一個問題永遠讀出同一個結果，也不需要網路。

import type { StructuredQuery } from '../shared/query.ts';
import {
  FIRST_MONTH,
  GROUP_IDS,
  GROUP_WORDS,
  type GroupId,
  LAST_MONTH,
  METRIC_IDS,
  METRIC_WORDS,
  type MetricId,
  OVERVIEW_METRICS,
  OVERVIEW_WORDS,
  PLANT_IDS,
  PLANT_WORDS,
  type PlantId,
  TODAY,
} from '../shared/vocab.ts';
import { monthName, shiftMonth } from './period.ts';

export interface RuleReading {
  query: StructuredQuery | null;
  reason: 'no-metric' | 'period' | null;
}

const DIGITS: Record<string, string> = {
  一: '1',
  二: '2',
  三: '3',
  四: '4',
  五: '5',
  六: '6',
  七: '7',
  八: '8',
  九: '9',
  十: '10',
  十一: '11',
  十二: '12',
};
const digit = (text: string): number => Number(DIGITS[text] ?? text);

/** 全形轉半形、去空白。 */
export function normalize(question: string): string {
  return question.normalize('NFKC').replace(/\s+/g, '');
}

/** 長的詞先比對，比對到就從句子裡拿掉，短的詞才不會重複命中。 */
function takeWords<T extends string>(text: string, table: Record<T, { words: readonly string[] }>, ids: readonly T[]): { found: T[]; rest: string } {
  const entries = ids.flatMap((id) => table[id].words.map((word) => ({ id, word }))).sort((a, b) => b.word.length - a.word.length);
  const found = new Set<T>();
  let rest = text;
  for (const { id, word } of entries) {
    if (rest.includes(word)) {
      found.add(id);
      rest = rest.replaceAll(word, '／');
    }
  }
  return { found: ids.filter((id) => found.has(id)), rest };
}

const NUM = '(十[一二]?|[一二三四五六七八九]|1[0-2]|[1-9])';
const ISO = /(20\d{2})[-/](0[1-9]|1[0-2])(?!\d)/g;
const YEAR_NOW = Number(LAST_MONTH.slice(0, 4));
const THIS_MONTH = TODAY.slice(0, 7);

/** 沒寫年份的月份，指最近一個已經有資料的那個月：在 2026-12-01 說「12 月」是 2025 年 12 月。 */
function nearest(month: number): string {
  const key = `${YEAR_NOW}-${String(month).padStart(2, '0')}`;
  return key > LAST_MONTH ? shiftMonth(key, -12) : key;
}

/** 把有寫年份的月份換成 YYYY-MM，跨年的區間才不會讀錯：「去年10月到今年2月」變成「2025-10到2026-02」。 */
function datedMonths(text: string): string {
  const key = (year: number, month: string): string => `${year}-${String(digit(month)).padStart(2, '0')}`;
  return text
    .replace(new RegExp(`(20\\d{2})年${NUM}月`, 'g'), (_, year: string, month: string) => key(Number(year), month))
    .replace(new RegExp(`(去年|今年)的?${NUM}月`, 'g'), (_, word: string, month: string) => key(word === '去年' ? YEAR_NOW - 1 : YEAR_NOW, month));
}

/** 讀期間。回傳 null 代表問題裡沒寫；超出資料範圍由呼叫端判斷。 */
export function readPeriod(text: string): { from: string; to: string } | null {
  const yearText = text.match(/(20\d{2})年?/)?.[1];
  const year = yearText ? Number(yearText) : text.includes('去年') ? YEAR_NOW - 1 : text.includes('今年') ? YEAR_NOW : null;
  const at = (month: number): string => (year ? `${year}-${String(month).padStart(2, '0')}` : nearest(month));

  const dated = datedMonths(text);
  const iso = [...dated.matchAll(ISO)].map((m) => `${m[1]}-${m[2]}`).sort();
  if (iso.length > 1) return { from: iso[0], to: iso.at(-1)! };
  if (iso.length === 1) {
    // 「2025年3月到5月」：後面的月份沒寫年份，就是同一年；比前面小就是隔年
    const until = dated.match(new RegExp(`\\d{4}[-/]\\d{2}(?:到|至|~|-|–)${NUM}月`));
    if (!until) return { from: iso[0], to: iso[0] };
    const to = `${iso[0].slice(0, 4)}-${String(digit(until[1])).padStart(2, '0')}`;
    return { from: iso[0], to: to < iso[0] ? shiftMonth(to, 12) : to };
  }

  const range = text.match(new RegExp(`${NUM}月?(?:到|至|~|-|–)${NUM}月`));
  if (range) {
    const [from, to] = [at(digit(range[1])), at(digit(range[2]))];
    return from <= to ? { from, to } : { from: shiftMonth(from, -12), to };
  }

  // 先看「上一季」「這一季」，不然會被當成「一季」。資料只到 11 月底，所以「這一季」是 10 到 11 月，「上一季」是 7 到 9 月
  if (/上一?季/.test(text)) return { from: `${YEAR_NOW}-07`, to: `${YEAR_NOW}-09` };
  if (/[這本]一?季/.test(text)) return { from: `${YEAR_NOW}-10`, to: LAST_MONTH };

  const quarter = text.match(/第?([一二三四1-4])季|[Qq]([1-4])/);
  if (quarter) {
    const start = (digit(quarter[1] ?? quarter[2]) - 1) * 3 + 1;
    const from = at(start);
    const end = shiftMonth(from, 2);
    return { from, to: end > LAST_MONTH && from <= LAST_MONTH ? LAST_MONTH : end };
  }

  const recent = text.match(/(?:近|最近|過去)([一二兩三四五六七八九十]+|\d+)個?月/);
  if (recent) {
    const count = recent[1] === '兩' ? 2 : digit(recent[1]);
    if (count > 0) return { from: shiftMonth(LAST_MONTH, 1 - count), to: LAST_MONTH };
  }

  if (/上上個?月/.test(text)) return { from: shiftMonth(LAST_MONTH, -1), to: shiftMonth(LAST_MONTH, -1) };
  if (/上個?月/.test(text)) return { from: LAST_MONTH, to: LAST_MONTH };
  if (text.includes('上半年')) return { from: at(1), to: at(6) };
  if (text.includes('下半年')) return { from: `${year ?? YEAR_NOW}-07`, to: year === YEAR_NOW - 1 ? `${year}-12` : LAST_MONTH };

  if (/(近|最近|過去)(一年|1年)/.test(text)) return { from: shiftMonth(LAST_MONTH, -11), to: LAST_MONTH };
  if (/(近|最近|過去)半年/.test(text)) return { from: shiftMonth(LAST_MONTH, -5), to: LAST_MONTH };
  if (/這個?月|本月/.test(text)) return { from: THIS_MONTH, to: THIS_MONTH };

  const singles = [...text.matchAll(new RegExp(`${NUM}月(?!份?報)`, 'g'))].map((m) => at(digit(m[1]))).sort();
  if (singles.length) return { from: singles[0], to: singles.at(-1)! };
  if (year) return { from: `${year}-01`, to: year === YEAR_NOW ? LAST_MONTH : `${year}-12` };
  return null;
}

export function readByRules(question: string): RuleReading {
  const text = normalize(question);
  const groups = takeWords(text, GROUP_WORDS, GROUP_IDS);
  const metrics = takeWords(groups.rest, METRIC_WORDS, METRIC_IDS);
  const plants = takeWords(metrics.rest, PLANT_WORDS, PLANT_IDS).found as PlantId[];

  let ids: MetricId[] = metrics.found;
  if (!ids.length && OVERVIEW_WORDS.some((word) => text.includes(word)) && (plants.length || /全廠|公司|工廠|上個?月|月|季|今年|去年/.test(text)))
    ids = [...OVERVIEW_METRICS];
  if (!ids.length) return { query: null, reason: 'no-metric' };

  const period = readPeriod(text) ?? { from: LAST_MONTH, to: LAST_MONTH };
  if (period.from < FIRST_MONTH || period.to > LAST_MONTH || period.from > period.to) return { query: null, reason: 'period' };

  return {
    query: {
      metrics: ids,
      ...period,
      plants: plants.length === PLANT_IDS.length ? [] : plants,
      groupBy: (groups.found[0] as GroupId | undefined) ?? null,
    },
    reason: null,
  };
}

/**
 * 問題裡有、但這個 Demo 沒有拿來篩選的條件，以及不會回答的部分。
 * 不管題目是規則還是模型讀的都跑這一段：與其默默忽略，不如寫在畫面上。
 */
export function readingNotes(question: string, by: 'rules' | 'ai'): string[] {
  const text = normalize(question);
  const notes: string[] = [];
  // 模型可能讀懂規則讀不懂的期間寫法，所以這一句只在規則讀題時寫
  if (by === 'rules' && !readPeriod(text)) notes.push(`問題沒有寫期間，用上個月（${monthName(LAST_MONTH)}）。`);
  const dated = datedMonths(text);
  const months = new Set([...dated.matchAll(ISO), ...dated.matchAll(new RegExp(`${NUM}月(?!份?報)`, 'g'))].map((m) => m[0]));
  if (by === 'rules' && months.size > 1 && !/到|至|~|–|月-/.test(text)) notes.push('讀到不只一個月份，用最早到最晚的整段期間。');
  if (/今天|昨天|本週|這週|上週|今日|昨日/.test(text)) notes.push('資料以整個月為單位，不能只看某一天或某一週。');
  const region = ['歐洲', '北美', '亞洲'].find((word) => text.includes(word));
  if (region) notes.push(`讀到「${region}」，但問題只能用期間和廠別篩選，這個條件沒有套用。想看地區差異可以問「各地區」。`);
  const product = ['金屬外殼', '固定支架', '小型馬達', '幫浦模組', '幫浦', '馬達', '控制板', '感測模組'].find((word) => text.includes(word));
  if (product) notes.push(`讀到「${product}」，但問題只能用期間和廠別篩選，這個條件沒有套用。想看產品差異可以問「各產品」。`);
  if (/為什麼|為何|原因|怎麼會/.test(text)) notes.push('這裡只查數字，不推測原因。');
  if (/預測|預估|下個?月|明年/.test(text)) notes.push('這裡只查已經發生的數字，不做預測。');
  if (/不良/.test(text)) notes.push('「不良率」用良率回答，兩者相加是 100%。');
  return notes;
}
