// 排名圖：比大小。數量用長條，從 0 開始；百分比用點，因為 91% 和 96% 畫成長條幾乎一樣長。

import type { MetricId } from '../shared/vocab.ts';
import { html, type Safe } from '../ui/dom.ts';
import { metricValue } from '../ui/format.ts';
import type { Tone } from './line.ts';
import { axisFor, isRate, shortValue } from './scale.ts';
import { tip } from './tip.ts';

export interface BarSpec {
  id: string;
  label: string;
  metric: MetricId;
  rows: { name: string; value: number | null; tone: Tone }[];
  width: number;
  /** 合計或整體的值，畫成一條參考線。只有百分比有意義。 */
  overall?: number | null;
}

const ROW = 38;
const n = (value: number): string => value.toFixed(1);

export function barChart(spec: BarSpec): Safe {
  const { metric, rows, width, overall } = spec;
  const rate = isRate(metric);
  const axis = axisFor(metric, [...rows.map((r) => r.value), rate ? (overall ?? null) : null]);
  const left = Math.min(width * 0.34, 24 + Math.max(...rows.map((r) => r.name.length)) * 13);
  const right = width - 92;
  const top = rate ? 26 : 6;
  const height = top + rows.length * ROW + 26;
  const x = (value: number): number => left + ((value - axis.min) / (axis.max - axis.min)) * (right - left);
  const share = rate ? 0 : rows.reduce((sum, r) => sum + (r.value ?? 0), 0);

  return html`
    <svg class="plot" id="${spec.id}" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-label="${spec.label}" tabindex="0" data-plot>
      ${axis.ticks.map((t) => html`<line class="gridline" x1="${n(x(t))}" x2="${n(x(t))}" y1="${top}" y2="${height - 24}"/><text class="tick" x="${n(x(t))}" y="${height - 8}" text-anchor="middle">${shortValue(metric, t)}</text>`)}
      ${rate && typeof overall === 'number' ? html`<line class="reference" x1="${n(x(overall))}" x2="${n(x(overall))}" y1="${top - 6}" y2="${height - 24}"/><text class="reference-text" x="${n(x(overall))}" y="${top - 12}" text-anchor="middle">合計 ${metricValue(metric, overall)}</text>` : ''}
      ${rows.map((row, i) => {
        const y = top + i * ROW + ROW / 2;
        const text = metricValue(metric, row.value);
        const facts = [{ tone: row.tone, name: spec.metric === 'complaints' ? '件數' : '數字', value: text }];
        if (share > 0 && row.value !== null) facts.push({ tone: row.tone, name: '占合計', value: `${((row.value / share) * 100).toFixed(1)}%` });
        const end = row.value === null ? left : x(row.value);
        const long = Math.max(end - left, 0);
        const round = Math.min(4, long);
        return html`<g class="stop" data-tip="${tip(row.name, facts)}">
          <rect class="hit" x="0" y="${n(y - ROW / 2)}" width="${width}" height="${ROW}"/>
          <text class="row-name" x="${n(left - 10)}" y="${n(y + 4)}" text-anchor="end">${row.name}</text>
          ${
            row.value === null
              ? ''
              : rate
                ? html`<line class="stem tone-${row.tone}" x1="${n(left)}" x2="${n(end)}" y1="${n(y)}" y2="${n(y)}"/><circle class="point tone-${row.tone}" cx="${n(end)}" cy="${n(y)}" r="6.5"/>`
                : html`<path class="bar tone-${row.tone}" d="M${n(left)} ${n(y - 10)}H${n(end - round)}q${n(round)} 0 ${n(round)} ${n(round)}V${n(y + 10 - round)}q0 ${n(round)} ${n(-round)} ${n(round)}H${n(left)}Z"/>`
          }
          <text class="row-value" x="${n((rate ? Math.max(end, left) : end) + 12)}" y="${n(y + 4)}">${text}</text>
        </g>`;
      })}
    </svg>`;
}
