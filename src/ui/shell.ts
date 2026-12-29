// 外框：示範控制列、導覽、目前這一頁。狀態或網址變了就重畫。

import { currentRoute, HOME, href } from '../core/router.ts';
import { store } from '../core/store.ts';
import { ROLE_IDS, ROLES, type RoleId } from '../domain/access.ts';
import { aboutPage } from '../pages/about.ts';
import { accessPage } from '../pages/access.ts';
import { askPage } from '../pages/ask.ts';
import { logPage } from '../pages/log.ts';
import { metricsPage } from '../pages/metrics.ts';
import type { Page } from '../pages/page.ts';
import { reportPage } from '../pages/report.ts';
import { sourcesPage } from '../pages/sources.ts';
import { $, html, on, type Safe, setHtml, toast } from './dom.ts';
import { roleName } from './format.ts';

export const PAGES: readonly Page[] = [askPage, reportPage, metricsPage, sourcesPage, accessPage, logPage, aboutPage];

const demoBar = (): Safe => {
  const { role } = store.state;
  return html`
    <div class="demo-inner">
      <strong>Demo 控制</strong>
      <span class="demo-field"><label for="role">目前身分</label>
        <select id="role">${ROLE_IDS.map((id) => html`<option value="${id}" ${id === role ? 'selected' : ''}>${ROLES[id].name}</option>`)}</select></span>
      <span id="role-text">${ROLES[role].scopeText}；${ROLES[role].duty}</span>
      <button type="button" id="reset">恢復示範資料</button>
    </div>`;
};

const nav = (current: string): Safe =>
  html`<ul>${PAGES.map((page) => html`<li><a href="${href(page.path)}" ${page.path === current ? 'aria-current="page"' : ''}>${page.title}</a></li>`)}</ul>`;

export function mountShell(root: HTMLElement): void {
  root.innerHTML = html`
    <a class="skip" href="#main" id="skip">跳到內容</a>
    <aside class="demo-bar" id="demo-bar" aria-label="Demo 控制"></aside>
    <header class="top"><p class="brand">製造業問數據助理<small>作品集 Demo，資料全部虛構</small></p><nav id="nav" aria-label="主選單"></nav></header>
    <main id="main" tabindex="-1"></main>
    <footer class="foot"><p>作品集 Demo。公司、客戶、產品與數字全部虛構，與任何真實公司無關。</p></footer>
    <div id="toast" role="status"></div>`.text;

  const main = $('#main');
  let shownPath = '';

  const draw = (): void => {
    const route = currentRoute();
    const page = PAGES.find((p) => p.path === route.path);
    if (!page) {
      // 打錯的網址帶回首頁，不留一個空白頁
      location.replace(href(HOME));
      return;
    }
    document.title = `${page.title}｜製造業問數據助理 Demo`;
    setHtml($('#demo-bar'), demoBar());
    setHtml($('#nav'), nav(page.path));
    setHtml(main, page.render(route));
  };

  const go = (first: boolean): void => {
    const route = currentRoute();
    const moved = route.path !== shownPath;
    shownPath = route.path;
    PAGES.find((p) => p.path === route.path)?.enter?.(route, draw);
    draw();
    if (first) return;
    // 換頁把焦點放到標題，讀屏軟體才知道換頁了；點清單看明細時，移到明細
    const detail = main.querySelector<HTMLElement>('#detail-title');
    const wantsDetail = ['metric', 'table', 'id'].some((key) => route.query.has(key));
    if (detail && wantsDetail) {
      detail.focus({ preventScroll: true });
      detail.scrollIntoView({ block: 'start' });
    } else if (moved) {
      window.scrollTo(0, 0);
      main.querySelector<HTMLElement>('h1')?.focus({ preventScroll: true });
    }
  };

  for (const page of PAGES) page.bind?.(root, draw);
  on(root, 'click', '#skip', (_, event) => {
    // 網址的 # 用來換頁了，所以跳到內容要自己移動焦點
    event.preventDefault();
    main.focus();
  });
  on(root, 'change', '#role', (select) => {
    const role = (select as HTMLSelectElement).value as RoleId;
    store.setRole(role);
    toast(`已換成${roleName(role)}，問數據的那一題用新身分重查，記錄為 ${store.state.current?.logId}`);
  });
  on(root, 'click', '#reset', () => {
    store.reset();
    toast('已恢復示範資料：身分、權限、問題和紀錄都回到一開始的樣子');
  });
  store.subscribe(draw);
  window.addEventListener('hashchange', () => go(false));
  go(true);
}
