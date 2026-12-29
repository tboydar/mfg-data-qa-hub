// 月份的計算與寫法。所有期間都是整個月，格式 YYYY-MM。

import { FIRST_MONTH, LAST_MONTH } from '../shared/vocab.ts';

export function shiftMonth(month: string, by: number): string {
  const [year, m] = month.split('-').map(Number);
  const index = year * 12 + (m - 1) + by;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}`;
}

export function monthSpan(from: string, to: string): number {
  const [y1, m1] = from.split('-').map(Number);
  const [y2, m2] = to.split('-').map(Number);
  return (y2 - y1) * 12 + (m2 - m1) + 1;
}

/** 列出起訖月份之間的每個月（含頭含尾）。 */
export const monthsBetween = (from: string, to: string): string[] => Array.from({ length: monthSpan(from, to) }, (_, i) => shiftMonth(from, i));

/** 往前推同樣長度的期間；資料不夠就回 null，畫面上寫「沒有前期資料」。 */
export function previousPeriod(from: string, to: string): { from: string; to: string } | null {
  const span = monthSpan(from, to);
  const prev = { from: shiftMonth(from, -span), to: shiftMonth(to, -span) };
  return prev.from < FIRST_MONTH ? null : prev;
}

export function lastDay(month: string): string {
  const [year, m] = month.split('-').map(Number);
  return `${month}-${new Date(Date.UTC(year, m, 0)).getUTCDate()}`;
}

export function monthName(month: string): string {
  const [year, m] = month.split('-').map(Number);
  return `${year} 年 ${m} 月`;
}

export function periodName(from: string, to: string): string {
  if (from === to) return monthName(from);
  if (from === FIRST_MONTH && to === LAST_MONTH) return `${monthName(from)}到 ${monthName(to)}（全部資料）`;
  return from.slice(0, 4) === to.slice(0, 4) ? `${monthName(from)}到 ${Number(to.slice(5))} 月` : `${monthName(from)}到 ${monthName(to)}`;
}
