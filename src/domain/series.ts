// 圖表要的數列。全部向 metricAt() 要，圖上的點和表格裡的數字因此是同一個算法、同一組權限。
// 不能看或遮蔽的指標，points 是空的：後面畫圖的程式拿不到數字，也就畫不出來。

import { FIRST_MONTH, type GroupId, type MetricId, type PlantId } from '../shared/vocab.ts';
import type { Grants, RoleId } from './access.ts';
import { type MetricAnswer, metricAt, type Status } from './engine.ts';
import { monthsBetween, shiftMonth } from './period.ts';

const cache = new Map<string, MetricAnswer>();

/** 有快取的 metricAt()。資料是固定的，所以只要身分、權限和條件一樣，答案就一樣。 */
export function look(
  grants: Grants,
  role: RoleId,
  metric: MetricId,
  from: string,
  to: string,
  plants: PlantId[] = [],
  groupBy: GroupId | null = null,
): MetricAnswer {
  const key = [role, JSON.stringify(grants[role]), metric, from, to, plants.join(), groupBy].join('|');
  let found = cache.get(key);
  if (!found) {
    found = metricAt(grants, role, metric, from, to, plants, groupBy);
    if (cache.size > 3000) cache.clear();
    cache.set(key, found);
  }
  return found;
}

export interface Trend {
  metric: MetricId;
  status: Status;
  reason: string | null;
  points: { month: string; value: number | null }[];
}

/** 到某個月為止最近幾個月，最早只到有資料的第一個月。 */
const recentMonths = (to: string, count: number): string[] => monthsBetween(shiftMonth(to, 1 - count), to).filter((month) => month >= FIRST_MONTH);

/** 到某個月為止最近幾個月的走勢。最早只到有資料的第一個月。 */
export function monthTrend(grants: Grants, role: RoleId, metric: MetricId, to: string, count = 12, plants: PlantId[] = []): Trend {
  const months = recentMonths(to, count);
  const { status, reason, groups } = look(grants, role, metric, months[0], to, plants, 'month');
  const values = new Map(groups?.map((g) => [g.key, g.value]));
  return {
    metric,
    status,
    reason,
    points: status === 'ok' ? months.map((month) => ({ month, value: values.get(month) ?? null })) : [],
  };
}

/** 一條產線的走勢。每條產線只做一個產品，所以用「按產品拆開」就是產線的數字。 */
export function productTrend(grants: Grants, role: RoleId, metric: MetricId, to: string, plant: PlantId, product: string, count = 12): Trend {
  const months = recentMonths(to, count);
  const found = months.map((month) => look(grants, role, metric, month, month, [plant], 'product'));
  const last = found[found.length - 1];
  const ok = found.some((f) => f.status === 'ok');
  const valueAt = (answer: MetricAnswer): number | null => answer.groups?.find((g) => g.key === product)?.value ?? null;
  return {
    metric,
    status: ok ? 'ok' : last.status,
    reason: ok ? null : last.reason,
    points: ok ? months.map((month, i) => ({ month, value: valueAt(found[i]) })) : [],
  };
}
