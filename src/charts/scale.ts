// 座標軸的刻度、數字寫法，還有圖要畫多寬。

import { METRICS } from '../domain/metrics.ts';
import type { MetricId } from '../shared/vocab.ts';

export const isRate = (metric: MetricId): boolean => METRICS[metric].unit === '%';

export interface Axis {
  min: number;
  max: number;
  ticks: number[];
}

const STEPS = [1, 2, 2.5, 5, 10];

/** 刻度取整齊的數字。數量從 0 開始；百分比只看有資料的那一段，不然 91% 和 96% 看起來一樣高。 */
export function axisFor(metric: MetricId, values: readonly (number | null)[], count = 4): Axis {
  const real = values.filter((v): v is number => v !== null);
  const rate = isRate(metric);
  let low = rate ? Math.min(...real) : 0;
  let high = Math.max(...real);
  if (!real.length) [low, high] = [0, 1];
  // 全部一樣或差距太小時也要留一點高度，不要把雜訊放大成大起大落
  const least = rate ? 0.04 : 4;
  if (high - low < least) {
    const mid = (high + low) / 2;
    low = rate ? mid - least / 2 : 0;
    high = rate ? mid + least / 2 : Math.max(high, least);
  }
  const rough = (high - low) / count;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = (STEPS.find((s) => s * power >= rough) ?? 10) * power;
  let min = Math.floor(low / step + 1e-9) * step;
  let max = Math.ceil(high / step - 1e-9) * step;
  if (rate) {
    min = Math.max(0, min);
    // 滿分是 100%，刻度不畫超過
    max = Math.min(high <= 1 ? 1 : max, max);
  }
  const ticks: number[] = [];
  for (let t = min; t <= max + step / 1e6; t += step) ticks.push(Number(t.toFixed(6)));
  return { min, max: Math.max(max, ticks[ticks.length - 1]), ticks };
}

/** 刻度上的短寫法：95%、1.2 萬、800 萬。精確的數字在提示和表格裡。 */
export function shortValue(metric: MetricId, value: number): string {
  if (isRate(metric)) return `${Number((value * 100).toFixed(1))}%`;
  if (value >= 1e8) return `${Number((value / 1e8).toFixed(2))} 億`;
  if (value >= 1e4) return `${Number((value / 1e4).toFixed(1))} 萬`;
  return Math.round(value).toLocaleString('en-US');
}

/** 月份刻度：第一格和每年 1 月寫出年份，其他只寫月。 */
export function monthTick(month: string, first: boolean): string {
  const [year, m] = month.split('-').map(Number);
  return first || m === 1 ? `${year}/${m}` : `${m} 月`;
}

export const PHONE = 720;
export const SIDEBAR_FROM = 1080;
const SIDEBAR = 224;
const viewport = (): number => document.documentElement.clientWidth || window.innerWidth || 1280;
export const isPhone = (): boolean => viewport() <= PHONE;

/** 內容區的寬度，和 main.css 的版面一致。圖照實際寬度畫，字才不會被縮放。 */
export function contentWidth(): number {
  const width = viewport();
  if (width <= PHONE) return width - 32;
  if (width < SIDEBAR_FROM) return width - 64;
  return Math.min(width - SIDEBAR, 1240) - 72;
}

/** 分成幾欄時，每張圖在框裡能用的寬度。 */
export function chartWidth(columns: number, inset = 40): number {
  if (isPhone()) return contentWidth() - 28;
  return Math.floor((contentWidth() - (columns - 1) * 20) / columns) - inset;
}
