// 資料表的樣本列。不可看的欄位整欄不列，遮蔽的欄位標出來。

import { TABLES } from '../data/model.ts';
import type { Slice } from '../domain/access.ts';
import { html, type Safe } from './dom.ts';
import { cell } from './format.ts';

export function sampleRows(slice: Slice, count: number): Safe {
  const columns = slice.columns.filter((c) => c.grant !== 'deny');
  const hidden = slice.columns.filter((c) => c.grant === 'deny').map((c) => c.column.name);
  const rows = slice.rows.slice(-count).reverse();
  if (!rows.length) return html`<p class="muted">${slice.blocked ?? '這個範圍沒有資料'}。</p>`;
  return html`
    <div class="scroll" tabindex="0" role="region" aria-label="${TABLES[slice.table].name}的樣本列，可以左右捲動">
      <table class="grid rows">
        <caption>${TABLES[slice.table].name}：最近 ${rows.length} 列，共 ${slice.rows.length} 列</caption>
        <thead><tr>${columns.map(({ column }) => html`<th scope="col" class="${column.numeric ? 'num' : ''}">${column.name}</th>`)}</tr></thead>
        <tbody>${rows.map((row) => html`<tr>${columns.map(({ column }) => html`<td class="${column.numeric ? 'num' : ''}">${cell(column, row[column.id])}</td>`)}</tr>`)}</tbody>
      </table>
    </div>
    ${hidden.length ? html`<p class="muted">你的身分不能看的欄位沒有列出：${hidden.join('、')}。</p>` : ''}`;
}
