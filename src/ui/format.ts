// 數字與狀態的寫法。全站共用，同一個數字在每一頁長得一樣。

import { type Column, DECIMAL_COLUMNS } from '../data/model.ts';
import { GRANT_NAMES, type Grant, ROLES, type RoleId, scopeLabel } from '../domain/access.ts';
import type { MetricAnswer, Status } from '../domain/engine.ts';
import { METRICS } from '../domain/metrics.ts';
import { periodName } from '../domain/period.ts';
import type { StructuredQuery } from '../shared/query.ts';
import { GROUP_WORDS, METRIC_WORDS, type MetricId, PLANT_WORDS, type PlantId } from '../shared/vocab.ts';
import { html, type Safe } from './dom.ts';

export const integer = (value: number): string => Math.round(value).toLocaleString('en-US');

export function metricValue(id: MetricId, value: number | null): string {
  if (value === null) return '沒有資料';
  const { unit } = METRICS[id];
  return unit === '%' ? `${(value * 100).toFixed(1)}%` : `${integer(value)} ${unit}`;
}

/** 和前期相比：百分比類的指標寫百分點，其他寫增減幅度。 */
export function change(id: MetricId, value: number | null, previous: number | null): string {
  if (value === null || previous === null) return '沒有前期資料';
  const isRate = METRICS[id].unit === '%';
  if (!isRate && previous === 0) return value === 0 ? '持平' : '前期為 0';
  const delta = isRate ? (value - previous) * 100 : (value / previous - 1) * 100;
  const text = Math.abs(delta).toFixed(1);
  return text === '0.0' ? '持平' : `${delta > 0 ? '+' : '−'}${text}${isRate ? ' 百分點' : '%'}`;
}

const SHAPES = { ok: '●', warn: '▲', crit: '■' } as const;
type Tone = keyof typeof SHAPES;

/** 狀態標記：顏色、形狀、文字三種一起給，看不出顏色的人也分得出來。 */
export const mark = (tone: Tone, text: string): Safe =>
  html`<span class="mark mark-${tone}"><span aria-hidden="true">${SHAPES[tone]}</span>${text}</span>`;

const STATUS_MARKS: Record<Status, [Tone, string]> = {
  ok: ['ok', '可看'],
  masked: ['warn', '遮蔽'],
  denied: ['crit', '不可看'],
  empty: ['warn', '沒有資料'],
};
export const statusMark = (status: Status): Safe => mark(...STATUS_MARKS[status]);

const GRANT_TONES: Record<Grant, Tone> = { read: 'ok', mask: 'warn', deny: 'crit' };
export const grantMark = (grant: Grant): Safe => mark(GRANT_TONES[grant], GRANT_NAMES[grant]);

/** 表格裡放一個指標：有數字就寫數字，沒有就寫狀態和缺的權限。 */
export function metricCell(item: MetricAnswer): Safe {
  if (item.status === 'ok') return html`<span class="value">${metricValue(item.metric, item.value)}</span>`;
  return html`${statusMark(item.status)}${item.blockedBy.length ? html`<small class="why">${item.blockedBy.join('、')}</small>` : ''}`;
}

export const cell = (column: Column, value: string | number): string => {
  if (typeof value !== 'number') return column.id === 'plant' ? (PLANT_WORDS[value as PlantId]?.name ?? value) : value;
  return DECIMAL_COLUMNS.has(column.id) ? value.toFixed(2) : integer(value);
};

export const queryText = (role: RoleId, query: StructuredQuery): { label: string; text: string }[] => [
  { label: '指標', text: query.metrics.map((id) => METRIC_WORDS[id].name).join('、') },
  { label: '期間', text: periodName(query.from, query.to) },
  { label: '範圍', text: scopeLabel(role, query.plants) },
  { label: '拆開', text: query.groupBy ? `按${GROUP_WORDS[query.groupBy].name}` : '不拆，只看合計' },
];

export const roleName = (role: RoleId): string => ROLES[role].name;

/** 公式代入實際數字，例如「13,543 件 ÷ 14,239 件 = 95.1%」。 */
export function workedFormula(item: MetricAnswer): string {
  const numbers = item.parts.map((part) => `${part.label} ${integer(part.value)} ${part.unit}`);
  const text = METRICS[item.metric].work?.(numbers) ?? numbers.join(' ÷ ');
  return `${text} ＝ ${metricValue(item.metric, item.value)}`;
}
