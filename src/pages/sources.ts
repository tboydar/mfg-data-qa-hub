// 資料來源：四張表從哪個系統來、每個欄位屬於哪一類、目前的身分看得到什麼。

import { href } from '../core/router.ts';
import { store } from '../core/store.ts';
import { DATA_CLASSES, TABLE_IDS, TABLES, type TableId } from '../data/model.ts';
import { ROLES, readTable, type Slice } from '../domain/access.ts';
import { METRICS } from '../domain/metrics.ts';
import { FIRST_MONTH, LAST_MONTH, METRIC_IDS } from '../shared/vocab.ts';
import { html, type Safe } from '../ui/dom.ts';
import { grantMark, mark } from '../ui/format.ts';
import { sampleRows } from '../ui/table.ts';
import type { Page } from './page.ts';

const usedBy = (table: TableId) => METRIC_IDS.filter((id) => METRICS[id].needs.some((n) => n.table === table));

function detail(slice: Slice): Safe {
  const table = TABLES[slice.table];
  return html`
    <section class="panel" id="table-detail" aria-labelledby="detail-title">
      <h2 id="detail-title" tabindex="-1">${table.name}</h2>
      <dl class="facts">
        <div><dt>來源系統</dt><dd>${table.system}</dd></div>
        <div><dt>表名</dt><dd><code>${table.id}</code></dd></div>
        <div><dt>一列代表</dt><dd>${table.grain}</dd></div>
        <div><dt>更新頻率</dt><dd>${table.refresh}</dd></div>
        <div><dt>哪些指標在用</dt><dd>${usedBy(table.id).map((id, i) => html`${i ? '、' : ''}<a href="${href('/metrics', { metric: id })}">${METRICS[id].name}</a>`)}</dd></div>
      </dl>
      ${slice.blocked ? html`<p>${mark('crit', '不可看')} ${slice.blocked}。</p>` : ''}
      <table class="grid stack" id="columns">
        <caption>欄位與你的權限</caption>
        <thead><tr><th scope="col">欄位</th><th scope="col">代號</th><th scope="col">資料類別</th><th scope="col">你的權限</th></tr></thead>
        <tbody>${slice.columns.map(({ column, grant }) => html`<tr><th scope="row">${column.name}</th><td data-label="代號"><code>${column.id}</code></td><td data-label="資料類別">${column.cls ? DATA_CLASSES[column.cls].name : '識別用'}</td><td data-label="你的權限">${grantMark(slice.blocked ? 'deny' : grant)}</td></tr>`)}</tbody>
      </table>
      ${slice.blocked ? '' : sampleRows(slice, 8)}
    </section>`;
}

export const sourcesPage: Page = {
  path: '/sources',
  title: '資料來源',
  render: ({ query }) => {
    const { role, grants } = store.state;
    const asked = query.get('table') as TableId;
    const current = TABLE_IDS.includes(asked) ? asked : 'mes_work_orders';
    const slices = TABLE_IDS.map((id) => readTable(grants, role, id, { from: FIRST_MONTH, to: LAST_MONTH, plants: [] }));
    return html`
      <h1 tabindex="-1">資料來源</h1>
      <p class="lead">所有數字來自這四張表。列數是${ROLES[role].name}看得到的範圍：${ROLES[role].scopeText}。</p>
      <table class="grid stack" id="table-list">
        <caption class="sr-only">四張資料表</caption>
        <thead><tr><th scope="col">資料表</th><th scope="col">來源系統</th><th scope="col">一列代表</th><th scope="col">更新頻率</th><th scope="col" class="num">你看得到的列數</th></tr></thead>
        <tbody>${slices.map((slice) => {
          const table = TABLES[slice.table];
          return html`<tr class="${table.id === current ? 'is-selected' : ''}">
            <th scope="row"><a href="${href('/sources', { table: table.id })}" ${table.id === current ? 'aria-current="true"' : ''}>${table.name}</a></th>
            <td data-label="來源系統">${table.system}</td><td data-label="一列代表">${table.grain}</td><td data-label="更新頻率">${table.refresh}</td>
            <td class="num" data-label="你看得到的列數">${slice.blocked ? '整張不可看' : slice.rows.length.toLocaleString('en-US')}</td></tr>`;
        })}</tbody>
      </table>
      ${detail(slices[TABLE_IDS.indexOf(current)])}`;
  },
};
