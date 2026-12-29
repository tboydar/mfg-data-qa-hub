// 結構化查詢：讀題的唯一產出。不管是規則還是模型讀的，都要先過這裡的檢查才會拿去查資料。

import { FIRST_MONTH, GROUP_IDS, type GroupId, LAST_MONTH, METRIC_IDS, type MetricId, PLANT_IDS, type PlantId } from './vocab.ts';

export interface StructuredQuery {
  metrics: MetricId[];
  /** 起訖月份，含頭含尾，格式 YYYY-MM。 */
  from: string;
  to: string;
  /** 空陣列代表沒有限定廠別。 */
  plants: PlantId[];
  groupBy: GroupId | null;
}

export type Checked = { ok: true; query: StructuredQuery } | { ok: false; reason: 'shape' | 'no-metric' | 'period' };

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

function pick<T extends string>(value: unknown, allowed: readonly T[]): T[] | null {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) return null;
  if (value.some((item) => !allowed.includes(item as T))) return null;
  // 照詞彙表的順序排，同一個問題不管怎麼讀，畫面上的順序都一樣
  return allowed.filter((item) => value.includes(item));
}

/**
 * 檢查一份來路不明的查詢（模型的輸出、localStorage 裡的舊資料）。
 * 只收詞彙表裡的代號；多出來的欄位一律丟掉，所以模型塞的數字或文字進不了後面的計算。
 */
export function checkQuery(input: unknown): Checked {
  if (!isObject(input)) return { ok: false, reason: 'shape' };
  const metrics = pick(input.metrics, METRIC_IDS);
  const plants = pick(input.plants, PLANT_IDS);
  if (!metrics || !plants) return { ok: false, reason: 'shape' };

  const group = input.groupBy ?? null;
  if (group !== null && !GROUP_IDS.includes(group as GroupId)) return { ok: false, reason: 'shape' };
  if (!metrics.length) return { ok: false, reason: 'no-metric' };

  const { from, to } = input;
  if (typeof from !== 'string' || typeof to !== 'string' || !MONTH.test(from) || !MONTH.test(to)) return { ok: false, reason: 'shape' };
  if (from > to || from < FIRST_MONTH || to > LAST_MONTH) return { ok: false, reason: 'period' };

  // 三個廠都點名等於沒有限定
  return { ok: true, query: { metrics, from, to, plants: plants.length === PLANT_IDS.length ? [] : plants, groupBy: group as GroupId | null } };
}
