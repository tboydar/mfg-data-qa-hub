// 折線圖：看走勢。一張圖只有一個縱軸、一種單位；要比兩個指標就畫兩張。

import { monthName } from '../domain/period.ts';
import type { MetricId } from '../shared/vocab.ts';
import { html, type Safe } from '../ui/dom.ts';
import { metricValue } from '../ui/format.ts';
import { axisFor, isRate, monthTick, shortValue } from './scale.ts';
import { tip } from './tip.ts';

/** p1–p3 是三座廠固定的顏色；focus 是要看的那一條；rest 是拿來對照的其他條。 */
export type Tone = 'p1' | 'p2' | 'p3' | 'focus' | 'rest';

export interface Series {
  name: string;
  tone: Tone;
  values: (number | null)[];
}

export interface LineSpec {
  id: string;
  /** 給讀屏軟體的一句話，說這張圖在畫什麼。 */
  label: string;
  metric: MetricId;
  months: string[];
  series: Series[];
  width: number;
  height?: number;
  /** 問的那一段期間，用底色標出來。 */
  period?: { from: string; to: string };
  reference?: { value: number; text: string };
  /** 線的尾端直接寫名字或數字。 */
  ends?: 'value' | 'name' | 'none';
}

const n = (value: number): string => value.toFixed(1);

export function lineChart(spec: LineSpec): Safe {
  const { metric, months, series, width, reference, period, ends = 'value' } = spec;
  const height = spec.height ?? 220;
  const axis = axisFor(metric, [...series.flatMap((s) => s.values), reference?.value ?? null]);
  const box = { left: 52, right: width - (ends === 'none' ? 14 : 62), top: 16, bottom: height - 28 };
  const step = months.length > 1 ? (box.right - box.left) / (months.length - 1) : 0;
  const x = (i: number): number => (months.length > 1 ? box.left + i * step : (box.left + box.right) / 2);
  const y = (value: number): number => box.bottom - ((value - axis.min) / (axis.max - axis.min)) * (box.bottom - box.top);
  const last = months.length - 1;

  // 沒有資料的月份斷開，不要連成一條假的線
  const path = (values: Series['values']): string =>
    values.reduce((d, v, i) => (v === null ? d : `${d}${i === 0 || values[i - 1] === null ? 'M' : 'L'}${n(x(i))} ${n(y(v))}`), '');
  const every = Math.max(1, Math.ceil(48 / Math.max(step, 1)));
  const drawn = [...series].sort((a, b) => Number(a.tone !== 'rest') - Number(b.tone !== 'rest'));
  const lead = series.filter((s) => s.tone !== 'rest');
  const area = lead.length === 1 && !isRate(metric) ? lead[0] : null;
  const start = period ? months.indexOf(period.from) : -1;
  const end = period ? months.indexOf(period.to) : -1;
  const pad = Math.min(step / 2, 14);

  return html`
    <svg class="plot" id="${spec.id}" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-label="${spec.label}" tabindex="0" data-plot>
      ${axis.ticks.map((t) => html`<line class="gridline" x1="${box.left}" x2="${box.right}" y1="${n(y(t))}" y2="${n(y(t))}"/><text class="tick" x="${box.left - 8}" y="${n(y(t) + 4)}" text-anchor="end">${shortValue(metric, t)}</text>`)}
      ${start >= 0 && end >= 0 && months.length > 1 ? html`<rect class="period" x="${n(x(start) - pad)}" y="${box.top - 8}" width="${n(x(end) - x(start) + pad * 2)}" height="${box.bottom - box.top + 8}"/>` : ''}
      ${months.map((m, i) => ((last - i) % every === 0 ? html`<text class="tick" x="${n(x(i))}" y="${height - 8}" text-anchor="middle">${monthTick(m, i === last % every)}</text>` : ''))}
      ${reference ? html`<line class="reference" x1="${box.left}" x2="${box.right}" y1="${n(y(reference.value))}" y2="${n(y(reference.value))}"/><text class="reference-text" x="${box.left + 6}" y="${n(y(reference.value) - 6)}">${reference.text}</text>` : ''}
      ${area ? html`<path class="area tone-${area.tone}" d="${path(area.values)}L${n(x(last))} ${box.bottom}L${n(x(area.values.findIndex((v) => v !== null)))} ${box.bottom}Z"/>` : ''}
      ${drawn.map((s) => html`<path class="line tone-${s.tone}" d="${path(s.values)}"/>`)}
      ${lead.map((s) => {
        const value = s.values[last];
        if (value === null || value === undefined) return '';
        return html`<circle class="end tone-${s.tone}" cx="${n(x(last))}" cy="${n(y(value))}" r="4.5"/>${ends === 'none' ? '' : html`<text class="end-text" x="${n(x(last) + 9)}" y="${n(y(value) + 4)}">${ends === 'value' ? shortValue(metric, value) : s.name}</text>`}`;
      })}
      ${months.map((month, i) => {
        const shown = series.filter((s) => s.values[i] !== null && s.values[i] !== undefined);
        const rows = shown.map((s) => ({ tone: s.tone, name: s.name, value: metricValue(metric, s.values[i]) }));
        return html`<g class="stop" data-tip="${tip(monthName(month), rows)}">
          <rect class="hit" x="${n(x(i) - Math.max(step / 2, 12))}" y="0" width="${n(Math.max(step, 24))}" height="${height}"/>
          <line class="cross" x1="${n(x(i))}" x2="${n(x(i))}" y1="${box.top}" y2="${box.bottom}"/>
          ${shown.map((s) => html`<circle class="dot tone-${s.tone}" cx="${n(x(i))}" cy="${n(y(s.values[i]!))}" r="4.5"/>`)}
        </g>`;
      })}
    </svg>`;
}

/** 數字卡裡的小走勢線。只看形狀，不讀數字，所以沒有軸。 */
export function sparkline(values: (number | null)[], width = 132, height = 34): Safe {
  const real = values.filter((v): v is number => v !== null);
  if (real.length < 2) return html``;
  const low = Math.min(...real);
  const span = Math.max(...real) - low || 1;
  const x = (i: number): number => 3 + (i * (width - 10)) / (values.length - 1);
  const y = (v: number): number => height - 5 - ((v - low) / span) * (height - 10);
  const d = values.reduce<string>((text, v, i) => (v === null ? text : `${text}${text ? 'L' : 'M'}${n(x(i))} ${n(y(v))}`), '');
  const end = values.length - 1;
  const tail = values[end];
  return html`<svg class="spark" viewBox="0 0 ${width} ${height}" aria-hidden="true"><path d="${d}"/>${tail === null ? '' : html`<circle cx="${n(x(end))}" cy="${n(y(tail))}" r="3.5"/>`}</svg>`;
}
