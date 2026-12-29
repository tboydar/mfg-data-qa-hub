// 廠區圖的說法：燈號叫什麼、差多少怎麼寫。3D、平面圖、表格和標題用同一組字。

import type { FactoryView, Light, LineView } from '../domain/factory-view.ts';
import { WATCH_RULES, worstFirst } from '../domain/factory-view.ts';
import { METRICS } from '../domain/metrics.ts';
import { monthName } from '../domain/period.ts';
import { PLANT_WORDS } from '../shared/vocab.ts';
import { html, type Safe } from './dom.ts';
import { integer, mark, metricValue } from './format.ts';
import type { LampColor } from './icons.ts';

export const LIGHT_WORDS: Record<Light, { name: string; lamp: LampColor }> = {
  alert: { name: '異常', lamp: 'red' },
  watch: { name: '留意', lamp: 'amber' },
  ok: { name: '正常', lamp: 'green' },
  none: { name: '沒有燈號', lamp: 'off' },
};
const TONES = { alert: 'crit', watch: 'warn', ok: 'ok' } as const;

export const lightMark = (light: Light): Safe =>
  light === 'none' ? html`<span class="muted">${LIGHT_WORDS.none.name}</span>` : mark(TONES[light], LIGHT_WORDS[light].name);

export const lineName = (line: LineView): string => `${PLANT_WORDS[line.plant].name} ${line.line}`;

export function gapText(gap: number | null): string {
  if (gap === null) return '沒有資料可比';
  const size = Math.abs(gap).toFixed(1);
  return size === '0.0' ? '持平' : `${gap > 0 ? '高' : '低'} ${size} 個百分點`;
}

/** 疊高的那個數字：有就寫件數，遮蔽就寫星號。 */
export function sizeText(view: FactoryView, line: LineView): string {
  if (view.size.status === 'masked') return '＊＊＊';
  return line.size === null ? '沒有資料' : `${integer(line.size)} 件`;
}

export function ruleText(view: FactoryView): string {
  const rule = WATCH_RULES[view.watch.metric];
  return `${METRICS[view.watch.metric].name}比前 6 個月低 ${rule.watch} 個百分點亮黃燈，低 ${rule.alert} 個百分點亮紅燈`;
}

/** 一句話講完這個月的重點。圖看不到的人，聽這一句就夠。 */
export function headline(view: FactoryView): string {
  const when = monthName(view.month);
  const name = METRICS[view.watch.metric].name;
  if (view.watch.status !== 'ok') return `${when}：你的身分看不到各產線的數字，圖上只有位置。`;
  const lines = worstFirst(view);
  const say = (line: LineView): string =>
    `${line.product}（${lineName(line)}）的${name} ${metricValue(view.watch.metric, line.now)}，比前 6 個月${gapText(line.gap)}`;
  const alerts = lines.filter((l) => l.light === 'alert');
  const watches = lines.filter((l) => l.light === 'watch');
  const more = alerts.length + watches.length - 1;
  const rest = more > 0 ? `，另外還有 ${more} 條產線要看` : '';
  if (alerts.length) return `${when}：${say(alerts[0])}${rest}。`;
  if (watches.length) return `${when}：沒有紅燈。${say(watches[0])}${rest}。`;
  return `${when}：看得到的 ${lines.filter((l) => l.light === 'ok').length} 條產線，${name}都在正常範圍。`;
}
