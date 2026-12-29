// 查詢紀錄：誰、什麼時候、問了什麼、怎麼讀、哪些被擋。只記結果狀態，不記數字。

import { href } from '../core/router.ts';
import { type LogEntry, store } from '../core/store.ts';
import { DATA_CLASSES, TABLES } from '../data/model.ts';
import { GRANT_NAMES } from '../domain/access.ts';
import { METRICS } from '../domain/metrics.ts';
import { FALLBACK_TEXT } from '../domain/reader.ts';
import { html, on, type Safe } from '../ui/dom.ts';
import { queryText, roleName, statusMark } from '../ui/format.ts';
import type { Page } from './page.ts';

let onlyBlocked = false;

const wasBlocked = (entry: LogEntry): boolean => entry.decisions.some((d) => d.status === 'denied');

function outcome(entry: LogEntry): string {
  if (!entry.query) return '讀不懂，沒有查';
  const count = (status: string): number => entry.decisions.filter((d) => d.status === status).length;
  return [
    ['ok', '可看'],
    ['masked', '遮蔽'],
    ['denied', '不可看'],
    ['empty', '沒有資料'],
  ]
    .filter(([status]) => count(status))
    .map(([status, name]) => `${name} ${count(status)}`)
    .join('、');
}

function detail(entry: LogEntry): Safe {
  return html`
    <section class="panel" id="log-detail" aria-labelledby="detail-title">
      <h2 id="detail-title" tabindex="-1">${entry.id}</h2>
      <dl class="facts">
        <div><dt>時間</dt><dd>${entry.at}（示範時間）</dd></div>
        <div><dt>身分</dt><dd>${roleName(entry.role)}</dd></div>
        <div><dt>問題</dt><dd>${entry.question}</dd></div>
        <div><dt>誰讀題</dt><dd>${entry.by === 'ai' ? `Cloudflare Workers AI（${entry.model}）` : `規則模擬。${entry.fallback ? `${FALLBACK_TEXT[entry.fallback]}。` : ''}`}</dd></div>
        ${entry.query ? queryText(entry.role, entry.query).map(({ label, text }) => html`<div><dt>${label}</dt><dd>${text}</dd></div>`) : ''}
        <div><dt>讀了哪些資料</dt><dd>${entry.reads.map((r) => `${TABLES[r.table].name} ${r.rows} 列`).join('、') || '沒有讀取任何資料'}</dd></div>
      </dl>
      ${
        entry.decisions.length
          ? html`<table class="grid stack">
              <caption>每個指標的判定</caption>
              <thead><tr><th scope="col">指標</th><th scope="col">狀態</th><th scope="col">原因</th><th scope="col">等同的 SQL</th></tr></thead>
              <tbody>${entry.decisions.map((d) => html`<tr><th scope="row">${METRICS[d.metric].name}</th><td data-label="狀態">${statusMark(d.status)}</td><td data-label="原因">${d.reason ?? '欄位和範圍都在權限內'}</td><td data-label="等同的 SQL">${d.sql ? html`<pre><code>${d.sql}</code></pre>` : '沒有執行'}</td></tr>`)}</tbody>
            </table>`
          : ''
      }
    </section>`;
}

export const logPage: Page = {
  path: '/log',
  title: '查詢紀錄',
  render: ({ query }) => {
    const { log, changes, role } = store.state;
    const isSteward = role === 'steward';
    const visible = isSteward ? log : log.filter((entry) => entry.role === role);
    const shown = onlyBlocked ? visible.filter(wasBlocked) : visible;
    const asked = query.get('id');
    const open = visible.find((entry) => entry.id === asked);
    return html`
      <h1 tabindex="-1">查詢紀錄</h1>
      <p class="lead">每一次查詢都會記下來，包括被擋下的。紀錄不存數字，免得紀錄本身變成另一個外流的地方。</p>
      <p id="log-scope">${isSteward ? `你是資料管理員，看得到所有人的紀錄，共 ${visible.length} 筆。` : `${roleName(role)}只看得到自己的紀錄，共 ${visible.length} 筆。資料管理員看得到全部。`}</p>
      ${asked && !open ? html`<p>找不到 ${asked}，或這一筆不是你的紀錄。</p>` : ''}
      <p class="field"><label><input type="checkbox" id="only-blocked" ${onlyBlocked ? 'checked' : ''} /> 只看有指標被擋下的</label></p>
      ${
        shown.length
          ? html`<table class="grid stack" id="log">
              <caption class="sr-only">查詢紀錄</caption>
              <thead><tr><th scope="col">編號</th><th scope="col">時間</th><th scope="col">身分</th><th scope="col">問題</th><th scope="col">誰讀題</th><th scope="col">結果</th></tr></thead>
              <tbody>${shown.map((entry) => html`<tr class="${entry === open ? 'is-selected' : ''}"><th scope="row"><a href="${href('/log', { id: entry.id })}" ${entry === open ? 'aria-current="true"' : ''}>${entry.id}</a></th><td data-label="時間">${entry.at}</td><td data-label="身分">${roleName(entry.role)}</td><td data-label="問題">${entry.question}</td><td data-label="誰讀題">${entry.by === 'ai' ? 'AI' : '規則模擬'}</td><td data-label="結果">${outcome(entry)}</td></tr>`)}</tbody>
            </table>`
          : html`<p>沒有符合的紀錄。</p>`
      }
      ${open ? detail(open) : html`<p class="muted">點編號看這一筆讀了什麼、哪些被擋、等同的 SQL。</p>`}
      <h2>權限異動</h2>
      ${
        changes.length
          ? html`<table class="grid stack" id="changes">
              <caption class="sr-only">權限異動</caption>
              <thead><tr><th scope="col">編號</th><th scope="col">時間</th><th scope="col">誰改的</th><th scope="col">對象</th><th scope="col">資料類別</th><th scope="col">改了什麼</th></tr></thead>
              <tbody>${changes.map((c) => html`<tr><th scope="row">${c.id}</th><td data-label="時間">${c.at}</td><td data-label="誰改的">${roleName(c.by)}</td><td data-label="對象">${roleName(c.role)}</td><td data-label="資料類別">${DATA_CLASSES[c.cls].name}</td><td data-label="改了什麼">${GRANT_NAMES[c.from]} → ${GRANT_NAMES[c.to]}</td></tr>`)}</tbody>
            </table>`
          : html`<p>還沒有人改過權限。資料管理員可以到<a href="${href('/access')}">權限設定</a>修改。</p>`
      }`;
  },
  bind(root, redraw) {
    on(root, 'change', '#only-blocked', (input) => {
      onlyBlocked = (input as HTMLInputElement).checked;
      redraw();
    });
  },
};
