// 問數據和月報表的圖。畫的就是旁邊那張表的數字，沒有另外算一次。

import { allowedPlants, type Grants, type RoleId } from '../domain/access.ts';
import type { Answer, MetricAnswer } from '../domain/engine.ts';
import { METRICS } from '../domain/metrics.ts';
import { monthsBetween, periodName } from '../domain/period.ts';
import { look, monthTrend } from '../domain/series.ts';
import { GROUP_WORDS, METRIC_IDS, PLANT_IDS, PLANT_WORDS, type PlantId } from '../shared/vocab.ts';
import { html, type Safe } from '../ui/dom.ts';
import { metricValue } from '../ui/format.ts';
import { barChart } from './bars.ts';
import { lineChart, type Series, type Tone } from './line.ts';
import { chartPanel, legend, lockedChart } from './panels.ts';
import { chartWidth, contentWidth, isPhone } from './scale.ts';

/** 三座廠的顏色固定。少看得到一座廠，其他廠也不換顏色。 */
export const PLANT_TONES: Record<PlantId, Tone> = { P1: 'p1', P2: 'p2', P3: 'p3' };
const SHOWN_MONTHS = 12;
const BESIDE_FROM = 860;

/** 幾張圖排成幾欄。手機一律一欄。 */
const columnsFor = (count: number): number => (isPhone() ? 1 : Math.min(count, count === 4 ? 2 : 3));

function groupChart(item: MetricAnswer, result: Answer, width: number): Safe {
  const groups = item.groups ?? [];
  const { name } = METRICS[item.metric];
  const by = GROUP_WORDS[result.query.groupBy!].name;
  const id = `chart-${item.metric}`;
  if (result.query.groupBy === 'month') {
    return chartPanel(
      name,
      '每月',
      lineChart({
        id,
        label: `${name}，${periodName(result.query.from, result.query.to)}每個月的走勢`,
        metric: item.metric,
        months: groups.map((g) => g.key),
        series: [{ name, tone: 'focus', values: groups.map((g) => g.value) }],
        width,
      }),
    );
  }
  const tone = (key: string): Tone => (result.query.groupBy === 'plant' ? PLANT_TONES[key as PlantId] : 'focus');
  return chartPanel(
    name,
    `按${by}，${periodName(result.query.from, result.query.to)}`,
    barChart({
      id,
      label: `${name}按${by}比較`,
      metric: item.metric,
      rows: groups.map((g) => ({ name: g.label, value: g.value, tone: tone(g.key) })),
      width,
      overall: item.value,
    }),
  );
}

/** 沒有要求拆開的題目：畫出前後的走勢，把問的那一段標起來，才知道這個數字算高還是低。 */
function trendChart(item: MetricAnswer, result: Answer, grants: Grants, width: number): Safe {
  const { from, to, plants } = result.query;
  const trend = monthTrend(grants, result.role, item.metric, to, Math.max(SHOWN_MONTHS, monthsBetween(from, to).length), plants);
  const months = trend.points.map((p) => p.month);
  const { name } = METRICS[item.metric];
  const label = `${name}走勢，${periodName(months[0], to)}，標出來的是${periodName(from, to)}，數字是 ${metricValue(item.metric, item.value)}`;
  return chartPanel(
    name,
    `近 ${months.length} 個月，底色是問的期間`,
    lineChart({
      id: `chart-${item.metric}`,
      label,
      metric: item.metric,
      months,
      series: [{ name, tone: 'focus', values: trend.points.map((p) => p.value) }],
      width,
      period: { from, to },
    }),
  );
}

/** 只問一個指標又有拆開時，表格欄數少，圖放在表格旁邊，不用上下對照。 */
export const isBeside = (result: Answer): boolean =>
  result.metrics.length === 1 && Boolean(result.metrics[0].groups?.length) && contentWidth() >= BESIDE_FROM;

export function answerCharts(result: Answer, grants: Grants): Safe {
  const { metrics } = result;
  const columns = columnsFor(metrics.length);
  const width = chartWidth(isBeside(result) ? 2 : columns);
  return html`<section id="charts" class="charts" aria-labelledby="charts-title">
    <h3 id="charts-title">圖表</h3>
    <div class="chart-grid columns-${columns}">${metrics.map((item) => {
      // 不能看的指標只有原因，圖的形狀也不畫，免得看出高低
      if (item.status !== 'ok') return lockedChart(item);
      return item.groups?.length ? groupChart(item, result, width) : trendChart(item, result, grants, width);
    })}</div>
    <p class="muted hint">${isPhone() ? '點圖上任何一點，可以看那一點的數字。' : '滑鼠移到圖上，或點選圖後按左右鍵，可以看每一點的數字。'}</p>
  </section>`;
}

/** 月報表的九張小圖：同一個指標三座廠放在一起，看走勢有沒有分開。 */
export function reportCharts(grants: Grants, role: RoleId, month: string): Safe {
  const plants = allowedPlants(role, []) ?? PLANT_IDS;
  const columns = columnsFor(METRIC_IDS.length);
  const width = chartWidth(columns);
  return html`<section id="report-charts" class="charts" aria-labelledby="report-charts-title">
    <h2 id="report-charts-title">近 ${SHOWN_MONTHS} 個月的走勢</h2>
    ${plants.length > 1 ? legend(plants.map((id) => ({ tone: PLANT_TONES[id], name: PLANT_WORDS[id].name }))) : html`<p class="muted">只有${PLANT_WORDS[plants[0]].name}，其他廠不在你的權限內。</p>`}
    <div class="chart-grid columns-${columns}">${METRIC_IDS.map((id) => {
      const total = look(grants, role, id, month, month);
      if (total.status !== 'ok') return lockedChart(total);
      const lines = plants.map((plant) => ({ plant, trend: monthTrend(grants, role, id, month, SHOWN_MONTHS, [plant]) }));
      const months = lines[0].trend.points.map((p) => p.month);
      const series: Series[] = lines.map(({ plant, trend }) => ({
        name: PLANT_WORDS[plant].name,
        tone: PLANT_TONES[plant],
        values: trend.points.map((p) => p.value),
      }));
      const last = series.map((s) => `${s.name} ${metricValue(id, s.values[s.values.length - 1])}`).join('、');
      return chartPanel(
        METRICS[id].name,
        '',
        lineChart({
          id: `trend-${id}`,
          label: `${METRICS[id].name}，${periodName(months[0], month)}。最後一個月：${last}`,
          metric: id,
          months,
          series,
          width,
          height: 190,
          ends: 'none',
        }),
      );
    })}</div>
  </section>`;
}
