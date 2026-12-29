// 圖表外框：標題、圖例、不能看時的替代內容。各頁都用這幾個，長相才會一致。

import type { MetricAnswer, Status } from '../domain/engine.ts';
import { METRICS } from '../domain/metrics.ts';
import { html, type Safe } from '../ui/dom.ts';
import { statusMark } from '../ui/format.ts';
import { icon } from '../ui/icons.ts';
import type { Tone } from './line.ts';

export const chartPanel = (title: string, note: string | Safe, body: Safe | Safe[]): Safe =>
  html`<figure class="chart"><figcaption><strong>${title}</strong>${note ? html`<span>${note}</span>` : ''}</figcaption>${body}</figure>`;

export const legend = (items: { tone: Tone; name: string }[]): Safe =>
  html`<ul class="legend">${items.map((item) => html`<li><i class="key tone-${item.tone}" aria-hidden="true"></i>${item.name}</li>`)}</ul>`;

/** 看不到的指標不留白，也不畫一條假的線：寫清楚是哪一種狀態、為什麼。 */
export const lockedChart = (item: { metric: MetricAnswer['metric']; status: Status; reason: string | null }): Safe =>
  html`<figure class="chart is-locked"><figcaption><strong>${METRICS[item.metric].name}</strong></figcaption>
    <p class="locked">${icon('lock')}${statusMark(item.status)}<span>${item.reason}</span></p></figure>`;
