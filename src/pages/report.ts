// 月報表：一個月、九個指標、三個廠，下面是同樣九個指標近 12 個月的走勢。和問數據用同一個 answer()，所以兩邊的數字一定相同。

import { reportCharts } from '../charts/answer-charts.ts';
import { href } from '../core/router.ts';
import { store } from '../core/store.ts';
import { ROLES } from '../domain/access.ts';
import { metricAt } from '../domain/engine.ts';
import { METRICS } from '../domain/metrics.ts';
import { monthName, monthsBetween } from '../domain/period.ts';
import { FIRST_MONTH, LAST_MONTH, METRIC_IDS, PLANT_IDS, PLANT_WORDS } from '../shared/vocab.ts';
import { html, on } from '../ui/dom.ts';
import { metricCell, metricValue, statusMark } from '../ui/format.ts';
import type { Page } from './page.ts';

const MONTHS = monthsBetween(FIRST_MONTH, LAST_MONTH).reverse();

export const reportPage: Page = {
  path: '/report',
  title: '月報表',
  render: ({ query }) => {
    const { role, grants } = store.state;
    const asked = query.get('month') ?? '';
    const month = MONTHS.includes(asked) ? asked : LAST_MONTH;
    return html`
      <h1 tabindex="-1">月報表</h1>
      <p class="lead">固定格式的報表。數字和「問數據」由同一段程式計算，同一個月、同一個廠、同一個指標，兩邊一定相同。</p>
      <p class="field"><label for="report-month">月份</label>
        <select id="report-month">${MONTHS.map((m) => html`<option value="${m}" ${m === month ? 'selected' : ''}>${monthName(m)}</option>`)}</select>
      </p>
      <p class="muted">目前身分：${ROLES[role].name}，${ROLES[role].scopeText}。</p>
      <div class="scroll" tabindex="0" role="region" aria-label="月報表，可以左右捲動">
        <table class="grid" id="report">
          <caption>${monthName(month)}</caption>
          <thead><tr><th scope="col">指標</th>${PLANT_IDS.map((id) => html`<th scope="col" class="num">${PLANT_WORDS[id].name}</th>`)}<th scope="col" class="num">可看範圍合計</th><th scope="col"><span class="sr-only">查詢</span></th></tr></thead>
          <tbody>${METRIC_IDS.map((id) => {
            const total = metricAt(grants, role, id, month, month);
            const { name } = METRICS[id];
            const link = html`<td><a href="${href('/ask', { q: `${monthName(month).replaceAll(' ', '')}各廠的${name}` })}" aria-label="問這題：${name}">問這題</a></td>`;
            // 整個指標都不能看的時候，一列只寫一次原因，不要重複四格
            if (total.status !== 'ok')
              return html`<tr data-metric="${id}"><th scope="row">${name}</th><td colspan="4">${statusMark(total.status)} <span class="muted">${total.reason}</span></td>${link}</tr>`;
            return html`<tr data-metric="${id}"><th scope="row">${name}</th>
              ${PLANT_IDS.map((plant) => html`<td class="num" data-plant="${plant}">${metricCell(metricAt(grants, role, id, month, month, [plant]))}</td>`)}
              <td class="num" data-plant="all"><strong>${metricValue(id, total.value)}</strong></td>${link}</tr>`;
          })}</tbody>
        </table>
      </div>
      ${reportCharts(grants, role, month)}`;
  },
  bind(root) {
    on(root, 'change', '#report-month', (select) => {
      location.hash = href('/report', { month: (select as HTMLSelectElement).value });
    });
  },
};
