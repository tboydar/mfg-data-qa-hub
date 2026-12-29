// 工廠總覽：先看哪裡有問題，再往下問。3D 廠區、數字卡、走勢圖和表格都是同一組答案。

import { lineChart, sparkline } from '../charts/line.ts';
import { chartPanel } from '../charts/panels.ts';
import { chartWidth, contentWidth } from '../charts/scale.ts';
import { href } from '../core/router.ts';
import { store } from '../core/store.ts';
import { ROLES, type RoleId } from '../domain/access.ts';
import type { MetricAnswer } from '../domain/engine.ts';
import { allLines, BASE_MONTHS, type FactoryView, factoryView, type LineView, WATCH_IDS, type WatchId, worstFirst } from '../domain/factory-view.ts';
import { METRICS } from '../domain/metrics.ts';
import { monthName, monthsBetween, periodName, shiftMonth } from '../domain/period.ts';
import { look, monthTrend, productTrend } from '../domain/series.ts';
import { defaultMode, hasWebgl, isSceneReady, leaveScene, showScene, turnScene, type ViewMode } from '../scene/host.ts';
import { plan } from '../scene/plan.ts';
import { FIRST_MONTH, LAST_MONTH, METRIC_IDS, type MetricId, PLANT_WORDS } from '../shared/vocab.ts';
import { $, html, on, type Safe, setHtml } from '../ui/dom.ts';
import { change, metricValue, statusMark } from '../ui/format.ts';
import { icon, lamp } from '../ui/icons.ts';
import { gapText, headline, LIGHT_WORDS, lightMark, lineName, ruleText, sizeText } from '../ui/words.ts';
import type { Page } from './page.ts';

/** 燈號要和前 6 個月比，所以從有 6 個月前期資料的那個月開始。 */
const MONTHS = monthsBetween(shiftMonth(FIRST_MONTH, BASE_MONTHS), LAST_MONTH);

/** 每種身分先看哪六個數字。看不到的也列出來，才知道是權限擋的，不是沒有這個數字。 */
const CARDS: Record<RoleId, MetricId[]> = {
  plant: ['output', 'yield', 'utilization', 'otd', 'complaints', 'revenue'],
  finance: ['revenue', 'margin', 'cost', 'output', 'yield', 'otd'],
  sales: ['revenue', 'shipQty', 'otd', 'complaints', 'output', 'margin'],
  steward: ['output', 'yield', 'utilization', 'otd', 'revenue', 'margin'],
};
const LESS_IS_BETTER: ReadonlySet<MetricId> = new Set(['cost', 'complaints']);

let month = LAST_MONTH;
let watch: WatchId | null = null;
let picked: string | null = null;
let choice: ViewMode | null = null;
let player = 0;

/** 夠寬才把數字和走勢圖並排。 */
const isWide = (): boolean => contentWidth() >= 800;
const mode = (): ViewMode => (choice === '3d' && !hasWebgl() ? 'plan' : (choice ?? defaultMode()));
const view = (): FactoryView => factoryView(store.state.grants, store.state.role, month, watch);

/** 正在看的產線：自己點的優先；沒點過或看不到了，就選最該先看的那一條。 */
function current(now: FactoryView): LineView | null {
  return allLines(now).find((l) => l.id === picked) ?? worstFirst(now)[0] ?? null;
}

// ---- 數字卡 ----

function deltaMark(item: MetricAnswer): Safe {
  const text = change(item.metric, item.value, item.previous);
  if (item.value === null || item.previous === null || item.value === item.previous || text === '持平')
    return html`<span class="delta">${text}</span>`;
  const better = item.value > item.previous !== LESS_IS_BETTER.has(item.metric);
  return html`<span class="delta ${better ? 'is-better' : 'is-worse'}">${text}</span>`;
}

function card(id: MetricId): Safe {
  const { grants, role } = store.state;
  const item = look(grants, role, id, month, month);
  const { name } = METRICS[id];
  if (item.status !== 'ok')
    return html`<li class="kpi is-locked" data-metric="${id}"><span class="kpi-name">${name}</span><span class="kpi-value" aria-hidden="true">${item.status === 'masked' ? '＊＊＊' : '—'}</span>${statusMark(item.status)}<small>${item.blockedBy.length ? `缺「${item.blockedBy.join('、')}」` : item.reason}</small></li>`;
  const trend = monthTrend(grants, role, id, month);
  const [number, unit] = metricValue(id, item.value).split(' ');
  return html`<li class="kpi" data-metric="${id}">
    <a class="kpi-name" href="${href('/ask', { q: `${monthName(month).replaceAll(' ', '')}的${name}` })}">${name}</a>
    <strong class="kpi-value">${number}${unit ? html` <small>${unit}</small>` : ''}</strong>
    <span class="kpi-foot">${deltaMark(item)} <span class="sr-only">和上個月比</span></span>
    ${sparkline(trend.points.map((p) => p.value))}
  </li>`;
}

// ---- 選到的產線 ----

function linePanel(now: FactoryView): Safe {
  const line = current(now);
  if (!line) return html``;
  const { grants, role } = store.state;
  const before = shiftMonth(month, -1);
  const at = (id: MetricId, when: string): { item: MetricAnswer; value: number | null } => {
    const item = look(grants, role, id, when, when, [line.plant], 'product');
    // 客訴 0 件的產品不會出現在分組裡，但這張表看得到，所以是 0，不是沒有資料
    const value = item.groups?.find((g) => g.key === line.product)?.value ?? (id === 'complaints' && item.status === 'ok' ? 0 : null);
    return { item, value };
  };
  const ids: MetricId[] = METRIC_IDS.filter((id) => id !== 'cost' && look(grants, role, id, month, month).status === 'ok');
  const { metric } = now.watch;
  const question = `${monthName(month).replaceAll(' ', '')}${PLANT_WORDS[line.plant].name}各產品的${METRICS[metric].name}`;
  return html`
    <section class="panel line-panel ${isWide() ? 'is-wide' : ''}" id="line-panel" aria-labelledby="line-title">
      <div class="line-facts">
        <p class="eyebrow">${lineName(line)}</p>
        <h2 id="line-title">${line.product}</h2>
        <p class="line-state">${lamp(LIGHT_WORDS[line.light].lamp)}<span>${lightMark(line.light)}${line.gap === null ? '' : html`<br>${METRICS[metric].name}比前 6 個月${gapText(line.gap)}`}</span></p>
        ${
          ids.length
            ? html`<table class="grid plain" id="line-metrics"><caption class="sr-only">${line.product}的數字</caption>
                <thead><tr><th scope="col">指標</th><th scope="col" class="num">${Number(month.slice(5))} 月</th><th scope="col" class="num">${Number(before.slice(5))} 月</th></tr></thead>
                <tbody>${ids.map((id) => html`<tr data-metric="${id}"><th scope="row">${METRICS[id].name}</th><td class="num">${metricValue(id, at(id, month).value)}</td><td class="num">${metricValue(id, at(id, before).value)}</td></tr>`)}</tbody></table>
              <p><a href="${href('/ask', { q: question })}">問這題，看來源和公式</a></p>`
            : html`<p>${statusMark(now.watch.status)} <span class="muted">${now.watch.reason}</span></p>`
        }
      </div>
      ${now.watch.status === 'ok' ? lineTrend(now, line, Math.max(300, 160 + ids.length * 38)) : ''}
    </section>`;
}

const key = (look: string, text: string): Safe => html`<span class="key-item"><i class="key ${look}" aria-hidden="true"></i>${text}</span> `;

/** 這條線標色，其他條畫成灰的：問題是「它和平常、和別條線差多少」。 */
function lineTrend(now: FactoryView, line: LineView, height: number): Safe {
  const { grants, role } = store.state;
  const { metric } = now.watch;
  const others = allLines(now).filter((l) => l.id !== line.id);
  const trend = productTrend(grants, role, metric, month, line.plant, line.product);
  const months = trend.points.map((p) => p.month);
  // 準交率每月只有幾張單，全部畫在一起會變成一團，只畫這一條
  const rest = metric === 'otd' ? [] : others;
  return chartPanel(
    `${METRICS[metric].name}，近 ${months.length} 個月`,
    html`${key('tone-focus', line.product)}${line.base === null ? '' : key('is-dashed', `前 6 個月 ${metricValue(metric, line.base)}`)}${rest.length ? key('tone-rest', '其他產線') : ''}`,
    lineChart({
      id: 'line-trend',
      label: `${line.product}的${METRICS[metric].name}走勢，${periodName(months[0], month)}。最後一個月 ${metricValue(metric, line.now)}，前 6 個月 ${metricValue(metric, line.base)}。`,
      metric,
      months,
      width: isWide() ? Math.round(contentWidth() * 0.6) - 24 : chartWidth(1, 48),
      height: isWide() ? height : 260,
      series: [
        ...rest.map((l) => ({
          name: l.product,
          tone: 'rest' as const,
          values: productTrend(grants, role, metric, month, l.plant, l.product).points.map((p) => p.value),
        })),
        { name: line.product, tone: 'focus', values: trend.points.map((p) => p.value) },
      ],
      reference: line.base ?? undefined,
    }),
  );
}

// ---- 表格 ----

function linesTable(now: FactoryView): Safe {
  const lines = allLines(now);
  const { metric, status } = now.watch;
  const cell = (value: number | null): Safe => (status === 'ok' ? html`${metricValue(metric, value)}` : statusMark(status));
  return html`
    <section aria-labelledby="lines-title">
      <h2 id="lines-title">各產線的數字</h2>
      <p class="muted">和廠區圖是同一份資料。${status === 'ok' ? html`${ruleText(now)}。前 6 個月是 ${periodName(now.base.from, now.base.to)}合起來算。` : html`燈號要看${METRICS[metric].name}，${now.watch.reason}。`}</p>
      <table class="grid stack" id="lines">
        <caption class="sr-only">${monthName(month)}各產線</caption>
        <thead><tr><th scope="col">產品</th><th scope="col">產線</th><th scope="col" class="num">${METRICS[now.size.metric].name}</th><th scope="col" class="num">${METRICS[metric].name}</th><th scope="col" class="num">前 6 個月</th><th scope="col">差距</th><th scope="col">燈號</th></tr></thead>
        <tbody>${lines.map(
          (line) => html`<tr data-line-row="${line.id}"><th scope="row">${line.product}</th><td data-label="產線">${lineName(line)}</td>
            <td class="num" data-label="${METRICS[now.size.metric].name}">${sizeText(now, line)}</td><td class="num" data-label="${METRICS[metric].name}">${cell(line.now)}</td>
            <td class="num" data-label="前 6 個月">${cell(line.base)}</td><td data-label="差距">${status === 'ok' ? gapText(line.gap) : ''}</td><td data-label="燈號">${lightMark(line.light)}</td></tr>`,
        )}</tbody>
      </table>
    </section>`;
}

// ---- 廠區圖 ----

function legendLine(now: FactoryView): Safe {
  const layer =
    mode() === '3d' && now.size.status === 'ok' ? `每一層箱子是 ${now.layer.toLocaleString('en-US')} 件，疊越高，數量越多` : '長條越長，數量越多';
  return html`<ul class="scene-key">
    <li>${now.size.status === 'ok' ? `${METRICS[now.size.metric].name}：${layer}` : `${METRICS[now.size.metric].name}遮蔽，圖上大小都一樣`}</li>
    ${
      now.watch.status === 'ok'
        ? html`<li>${lamp('red')}異常</li><li>${lamp('amber')}留意</li><li>${lamp('green')}正常</li><li class="muted">${ruleText(now)}</li>`
        : html`<li>${lamp('off')}燈號不亮：${now.watch.reason}</li>`
    }
  </ul>`;
}

function watchChoice(now: FactoryView): Safe {
  const { grants, role } = store.state;
  return html`<fieldset class="segments" id="watch"><legend>燈號看</legend>${WATCH_IDS.map((id) => {
    const { status } = look(grants, role, id, month, month);
    const open = status === 'ok';
    return html`<label class="${open ? '' : 'is-off'}"><input type="radio" name="watch" value="${id}" id="watch-${id}" ${id === now.watch.metric && open ? 'checked' : ''} ${open ? '' : 'disabled'} />${METRICS[id].name}${open ? '' : html`<small>${status === 'masked' ? '遮蔽' : '不可看'}</small>`}</label>`;
  })}</fieldset>`;
}

function modeSwitch(): Safe {
  const now = mode();
  if (!hasWebgl()) return html`<p class="muted mode-note" id="mode-note">這個瀏覽器不能顯示 3D，這裡用平面圖，內容相同。</p>`;
  return html`<div class="mode" role="group" aria-label="廠區圖的畫法">
    <button type="button" id="mode-3d" data-mode="3d" aria-pressed="${String(now === '3d')}">3D</button>
    <button type="button" id="mode-plan" data-mode="plan" aria-pressed="${String(now === 'plan')}">平面</button>
  </div>`;
}

const stage = (now: FactoryView): Safe =>
  mode() === '3d'
    ? html`<div class="scene" id="scene">${isSceneReady() ? '' : html`<p class="scene-wait" role="status">正在載入 3D 廠區圖</p>`}</div>
      <div class="turn" role="group" aria-label="轉動廠區"><button type="button" id="turn-left" data-turn="-1" aria-label="廠區往左轉">${icon('left')}</button><button type="button" id="turn-right" data-turn="1" aria-label="廠區往右轉">${icon('right')}</button></div>`
    : html`<div id="scene-plan">${plan(now, current(now)?.id ?? null)}</div>`;

const headText = (now: FactoryView): string => headline(now);
const cards = (): Safe => html`${CARDS[store.state.role].map(card)}`;

/** 只換數字，不動月份滑桿本身。整頁重畫的話，拖到一半的滑桿會斷掉。 */
function paint(): void {
  const now = view();
  setHtml($('#overview-head'), html`${headText(now)}`);
  setHtml($('#cards'), cards());
  setHtml($('#month-name'), html`${monthName(month)}`);
  const slider = $<HTMLInputElement>('#month');
  slider.value = String(MONTHS.indexOf(month));
  slider.setAttribute('aria-valuetext', monthName(month));
  setHtml($('#watch-slot'), watchChoice(now));
  setHtml($('#scene-key'), legendLine(now));
  if (mode() === 'plan') setHtml($('#stage'), stage(now));
  setHtml($('#below'), html`${linePanel(now)}${linesTable(now)}`);
  syncScene();
}

function syncScene(): void {
  if (mode() !== '3d') {
    leaveScene();
    return;
  }
  void showScene(
    () => document.querySelector<HTMLElement>('#scene'),
    () => {
      const now = view();
      return { view: now, picked: current(now)?.id ?? null };
    },
    pick,
    () => {
      choice = 'plan';
      if (document.querySelector('#stage')) redrawStage();
    },
  );
}

function redrawStage(): void {
  const now = view();
  setHtml($('#stage'), stage(now));
  setHtml($('#mode-slot'), modeSwitch());
  setHtml($('#scene-key'), legendLine(now));
  syncScene();
}

function pick(id: string): void {
  picked = id;
  paint();
}

function stopPlaying(): void {
  clearInterval(player);
  player = 0;
  const button = document.querySelector('#play');
  if (button) setHtml(button, playLabel());
}
const playLabel = (): Safe => (player ? html`${icon('stop')}停` : html`${icon('play')}逐月播放`);

function play(): void {
  if (player) {
    stopPlaying();
    return;
  }
  if (month === LAST_MONTH) month = MONTHS[0];
  player = window.setInterval(() => {
    const next = MONTHS[MONTHS.indexOf(month) + 1];
    if (next) {
      month = next;
      paint();
    }
    if (!next || next === LAST_MONTH) stopPlaying();
  }, 900);
  setHtml($('#play'), playLabel());
  paint();
}

export const overviewPage: Page = {
  path: '/overview',
  title: '工廠總覽',
  render: () => {
    const now = view();
    return html`
      <h1 tabindex="-1">工廠總覽</h1>
      <p class="headline" id="overview-head" aria-live="polite">${headText(now)}</p>
      <ul class="cards" id="cards" aria-label="${ROLES[store.state.role].name}先看的數字">${cards()}</ul>
      ${METRIC_IDS.some((id) => look(store.state.grants, store.state.role, id, month, month).status === 'ok') ? html`<p class="muted cards-note">增減是和上個月比，小圖是近 12 個月的走勢。</p>` : ''}
      <section class="panel scene-panel" aria-labelledby="scene-title">
        <h2 id="scene-title" class="sr-only">廠區圖</h2>
        <div class="scene-bar">
          <div class="month-pick"><label for="month">月份</label>
            <input type="range" id="month" min="0" max="${MONTHS.length - 1}" step="1" value="${MONTHS.indexOf(month)}" aria-valuetext="${monthName(month)}" />
            <output id="month-name" for="month">${monthName(month)}</output>
            <button type="button" id="play">${playLabel()}</button></div>
          <div id="watch-slot">${watchChoice(now)}</div>
          <div id="mode-slot">${modeSwitch()}</div>
        </div>
        <div id="stage">${stage(now)}</div>
        <div id="scene-key">${legendLine(now)}</div>
      </section>
      <div id="below">${linePanel(now)}${linesTable(now)}</div>`;
  },
  after: syncScene,
  leave() {
    stopPlaying();
    leaveScene();
  },
  bind(root, redraw) {
    on(root, 'input', '#month', (input) => {
      stopPlaying();
      month = MONTHS[Number((input as HTMLInputElement).value)] ?? LAST_MONTH;
      paint();
    });
    on(root, 'click', '#play', play);
    on(root, 'change', '[name="watch"]', (input) => {
      watch = (input as HTMLInputElement).value as WatchId;
      paint();
    });
    on(root, 'click', '[data-line]', (button) => pick(button.dataset.line!));
    on(root, 'click', '[data-turn]', (button) => turnScene(Number(button.dataset.turn)));
    on(root, 'click', '[data-mode]', (button) => {
      choice = button.dataset.mode as ViewMode;
      redraw();
    });
  },
};
