// 指標口徑：每個指標只有一個正式定義，其他算法列出來並寫明差在哪裡。

import { href } from '../core/router.ts';
import { store } from '../core/store.ts';
import { TABLES } from '../data/model.ts';
import { grantOf, scopeLabel } from '../domain/access.ts';
import { metricAt } from '../domain/engine.ts';
import { METRICS } from '../domain/metrics.ts';
import { monthName } from '../domain/period.ts';
import { LAST_MONTH, METRIC_IDS, METRIC_WORDS, type MetricId } from '../shared/vocab.ts';
import { html, type Safe } from '../ui/dom.ts';
import { grantMark, metricValue, statusMark, workedFormula } from '../ui/format.ts';
import type { Page } from './page.ts';

function detail(id: MetricId): Safe {
  const { role, grants } = store.state;
  const metric = METRICS[id];
  const now = metricAt(grants, role, id, LAST_MONTH, LAST_MONTH);
  const names = METRIC_WORDS[id].words.filter((word) => word !== metric.name);
  return html`
    <section class="panel" id="metric-detail" aria-labelledby="detail-title">
      <h2 id="detail-title" tabindex="-1">${metric.name}</h2>
      <dl class="facts">
        <div><dt>公式</dt><dd>${metric.formula}</dd></div>
        <div><dt>規則</dt><dd>${metric.rule}</dd></div>
        <div><dt>負責</dt><dd>${metric.owner}，${metric.since} 起使用</dd></div>
        <div><dt>問的時候也可以說</dt><dd>${names.join('、') || '沒有別的說法'}</dd></div>
        <div><dt>${monthName(LAST_MONTH)}</dt><dd>${now.status === 'ok' ? html`${workedFormula(now)}<br /><span class="muted">${scopeLabel(role, [])}</span>` : html`${statusMark(now.status)} ${now.reason}`}</dd></div>
      </dl>
      <table class="grid stack">
        <caption>用到的欄位</caption>
        <thead><tr><th scope="col">資料表</th><th scope="col">欄位</th><th scope="col">你的權限</th></tr></thead>
        <tbody>${metric.needs.flatMap(({ table, columns }) =>
          columns.map((columnId) => {
            const column = TABLES[table].columns.find((c) => c.id === columnId)!;
            return html`<tr><th scope="row"><a href="${href('/sources', { table })}">${TABLES[table].name}</a></th><td data-label="欄位">${column.name} <code>${column.id}</code></td><td data-label="你的權限">${grantMark(grantOf(grants, role, column))}</td></tr>`;
          }),
        )}</tbody>
      </table>
      ${
        metric.alternatives.length
          ? html`<table class="grid stack" id="alternatives">
              <caption>別的算法，${monthName(LAST_MONTH)}會差多少</caption>
              <thead><tr><th scope="col">算法</th><th scope="col">怎麼算</th><th scope="col">在哪裡用</th><th scope="col" class="num">會得到</th></tr></thead>
              <tbody>${metric.alternatives.map((alt, i) => html`<tr><th scope="row">${alt.name}</th><td data-label="怎麼算">${alt.how}</td><td data-label="在哪裡用">${alt.usedBy}</td><td class="num" data-label="會得到">${now.status === 'ok' ? metricValue(id, now.alternatives[i].value) : statusMark(now.status)}</td></tr>`)}</tbody>
            </table>`
          : html`<p class="muted">沒有其他算法。</p>`
      }
      <p><a href="${href('/ask', { q: `上個月的${metric.name}` })}">到問數據查上個月的${metric.name}</a></p>
    </section>`;
}

export const metricsPage: Page = {
  path: '/metrics',
  title: '指標口徑',
  render: ({ query }) => {
    const asked = query.get('metric') as MetricId;
    const current = METRIC_IDS.includes(asked) ? asked : 'yield';
    return html`
      <h1 tabindex="-1">指標口徑</h1>
      <p class="lead">同一個名字常常有好幾種算法。這裡寫明全站用哪一種、誰負責、從哪個月開始，以及別的算法會得到多少。</p>
      <table class="grid stack" id="metric-list">
        <caption class="sr-only">九個指標</caption>
        <thead><tr><th scope="col">指標</th><th scope="col">公式</th><th scope="col">資料表</th><th scope="col">負責</th><th scope="col">別的算法</th></tr></thead>
        <tbody>${METRIC_IDS.map((id) => {
          const metric = METRICS[id];
          return html`<tr class="${id === current ? 'is-selected' : ''}">
            <th scope="row"><a href="${href('/metrics', { metric: id })}" ${id === current ? 'aria-current="true"' : ''}>${metric.name}</a></th>
            <td data-label="公式">${metric.formula}</td><td data-label="資料表">${metric.needs.map((n) => TABLES[n.table].name).join('、')}</td>
            <td data-label="負責">${metric.owner}</td><td data-label="別的算法">${metric.alternatives.length ? `${metric.alternatives.length} 種` : '沒有'}</td></tr>`;
        })}</tbody>
      </table>
      ${detail(current)}`;
  },
};
