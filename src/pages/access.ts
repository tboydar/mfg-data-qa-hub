// 權限設定：六種資料類別 × 四種身分。只有資料管理員能改，改了立刻影響每一頁，並留下紀錄。

import { href } from '../core/router.ts';
import { store } from '../core/store.ts';
import { DATA_CLASS_IDS, DATA_CLASSES, type DataClass } from '../data/model.ts';
import { GRANT_NAMES, type Grant, ROLE_IDS, ROLES, type RoleId } from '../domain/access.ts';
import { metricAt } from '../domain/engine.ts';
import { METRICS } from '../domain/metrics.ts';
import { LAST_MONTH, METRIC_IDS } from '../shared/vocab.ts';
import { html, on, type Safe, toast } from '../ui/dom.ts';
import { grantMark, roleName, statusMark } from '../ui/format.ts';
import type { Page } from './page.ts';

function grantCell(role: RoleId, cls: DataClass, editable: boolean): Safe {
  const grant = store.state.grants[role][cls];
  if (!editable || role === 'steward') return grantMark(grant);
  return html`<select id="grant-${role}-${cls}" data-role="${role}" data-cls="${cls}" class="grant-${grant}" aria-label="${roleName(role)}對${DATA_CLASSES[cls].name}的權限">
    ${(Object.keys(GRANT_NAMES) as Grant[]).map((g) => html`<option value="${g}" ${g === grant ? 'selected' : ''}>${GRANT_NAMES[g]}</option>`)}
  </select>`;
}

export const accessPage: Page = {
  path: '/access',
  title: '權限設定',
  render: () => {
    const { role, grants, changes } = store.state;
    const editable = role === 'steward';
    const roleHead = ROLE_IDS.map(
      (id) => html`<th scope="col" class="${id === role ? 'is-current' : ''}">${roleName(id)}<small>${ROLES[id].scopeText}</small></th>`,
    );
    return html`
      <h1 tabindex="-1">權限設定</h1>
      <p class="lead">權限給在資料類別上，讀資料的時候就套用。指標缺了任何一類，就算不出來。</p>
      <p id="access-hint">${editable ? '你是資料管理員，可以改其他三種身分的權限。自己那一欄不能改。每次修改都會記到權限異動。' : `目前身分是${roleName(role)}，只能看不能改。要試著修改，請在最上方把身分換成資料管理員。`}</p>
      <div class="scroll" tabindex="0" role="region" aria-label="權限表，可以左右捲動">
        <table class="grid" id="matrix">
          <caption>資料類別的權限</caption>
          <thead><tr><th scope="col">資料類別</th>${roleHead}</tr></thead>
          <tbody>${DATA_CLASS_IDS.map((cls) => html`<tr><th scope="row">${DATA_CLASSES[cls].name}<small>${DATA_CLASSES[cls].what}</small></th>${ROLE_IDS.map((id) => html`<td>${grantCell(id, cls, editable)}</td>`)}</tr>`)}</tbody>
        </table>
      </div>
      <p class="muted">可看：給原始值。遮蔽：知道有這個欄位，值換成＊＊＊。不可看：整個欄位不會送出來。</p>
      <div class="scroll" tabindex="0" role="region" aria-label="指標權限表，可以左右捲動">
        <table class="grid" id="derived">
          <caption>換算成指標，每個身分看得到什麼</caption>
          <thead><tr><th scope="col">指標</th>${roleHead}</tr></thead>
          <tbody>${METRIC_IDS.map((id) => html`<tr data-metric="${id}"><th scope="row"><a href="${href('/metrics', { metric: id })}">${METRICS[id].name}</a></th>${ROLE_IDS.map((r) => html`<td data-role="${r}">${statusMark(metricAt(grants, r, id, LAST_MONTH, LAST_MONTH).status)}</td>`)}</tr>`)}</tbody>
        </table>
      </div>
      <p>目前有 <a href="${href('/log')}">${changes.length} 筆權限異動</a>。</p>`;
  },
  bind(root) {
    on(root, 'change', '#matrix select', (el) => {
      const select = el as HTMLSelectElement;
      const role = select.dataset.role as RoleId;
      const cls = select.dataset.cls as DataClass;
      const to = select.value as Grant;
      if (store.setGrant(role, cls, to)) toast(`已把${roleName(role)}對「${DATA_CLASSES[cls].name}」的權限改成${GRANT_NAMES[to]}，並記到權限異動`);
    });
  },
};
