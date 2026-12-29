import { afterEach, beforeAll, beforeEach, describe, expect, test } from 'bun:test';
import { axisFor, shortValue } from '../../src/charts/scale.ts';
import { href } from '../../src/core/router.ts';
import { store } from '../../src/core/store.ts';
import { DEFAULT_GRANTS, type Grants, ROLE_IDS, type RoleId } from '../../src/domain/access.ts';
import { answer } from '../../src/domain/engine.ts';
import { allLines, factoryView, lightOf, WATCH_IDS, worstFirst } from '../../src/domain/factory-view.ts';
import { METRICS } from '../../src/domain/metrics.ts';
import { monthTrend, productTrend } from '../../src/domain/series.ts';
import { FIRST_MONTH, LAST_MONTH, METRIC_IDS, PLANT_IDS } from '../../src/shared/vocab.ts';
import { mountShell } from '../../src/ui/shell.ts';
import { headline } from '../../src/ui/words.ts';

const text = (selector: string, root: ParentNode = document): string => (root.querySelector(selector)?.textContent ?? '').replace(/\s+/g, ' ').trim();
const visit = async (path: string, query?: Record<string, string>): Promise<void> => {
  location.hash = href(path, query);
  window.dispatchEvent(new Event('hashchange'));
  await new Promise((resolve) => setTimeout(resolve, 0));
};
/** 圖上每一點的提示內容：[標題, 每一筆的數字]。 */
const tips = (id: string): { title: string; values: string[] }[] =>
  [...document.querySelectorAll<SVGElement>(`#${id} [data-tip]`)].map((stop) => {
    const [title, ...rows] = stop.getAttribute('data-tip')!.split('\n');
    return { title, values: rows.map((row) => row.split('\t')[2]) };
  });
const masked = (role: RoleId): Grants => ({ ...DEFAULT_GRANTS, [role]: { ...DEFAULT_GRANTS[role], production: 'mask' } });

beforeAll(() => {
  document.body.innerHTML = '<div id="app"></div>';
  mountShell(document.querySelector<HTMLElement>('#app')!);
});
beforeEach(async () => {
  store.reset();
  await visit('/overview');
});
afterEach(async () => {
  await visit('/ask');
});

describe('圖和表格是同一個數字', () => {
  test('問數據：按廠、按月、按產品拆開時，圖上每一點都等於表格那一格', async () => {
    store.setRole('finance');
    for (const question of ['上一季各廠的毛利率和產量', '今年每個月的良率', '上個月各產品的出貨金額', '去年各地區的客訴件數']) {
      await visit('/ask', { q: question });
      const { metrics: heads } = store.state.current!.reading.query!;
      heads.forEach((metric, column) => {
        const rows = [...document.querySelectorAll('#groups tbody tr')].map((row) => ({
          name: row.querySelector('th')!.textContent!,
          value: row.querySelectorAll('td')[column].textContent!,
        }));
        const drawn = tips(`chart-${metric}`);
        expect(rows.length).toBeGreaterThan(1);
        expect(drawn.map((d) => d.values[0])).toEqual(rows.map((r) => r.value));
      });
    }
  });

  test('問數據：沒有拆開時，走勢圖最後一點就是答案', async () => {
    store.setRole('finance');
    await visit('/ask', { q: '上個月的良率和出貨金額' });
    for (const metric of ['yield', 'revenue'] as const) {
      expect(tips(`chart-${metric}`).at(-1)!.values).toEqual([text(`#answer tr[data-metric="${metric}"] td.num`)]);
    }
  });

  test('月報表：九張圖最後一個月，等於表格裡每座廠的數字', async () => {
    store.setRole('finance');
    await visit('/report');
    for (const metric of METRIC_IDS) {
      const row = PLANT_IDS.map((plant) => text(`#report tr[data-metric="${metric}"] td[data-plant="${plant}"]`));
      expect(tips(`trend-${metric}`).at(-1)!.values).toEqual(row);
    }
  });

  test('工廠總覽：數字卡等於月報表，各產線的數字等於問數據', async () => {
    for (const role of ['plant', 'finance', 'sales'] as RoleId[]) {
      store.setRole(role);
      await visit('/overview');
      const cards = [...document.querySelectorAll<HTMLElement>('#cards .kpi:not(.is-locked)')].map((card) => [
        card.dataset.metric!,
        text('.kpi-value', card),
      ]);
      const view = factoryView(store.state.grants, role, LAST_MONTH);
      const lines = [...document.querySelectorAll('#lines tbody tr')].map((row) => [text('th', row), row.querySelectorAll('td')[1].textContent!]);
      await visit('/report');
      const column = role === 'plant' ? 'P2' : 'all';
      for (const [metric, value] of cards) expect(text(`#report tr[data-metric="${metric}"] td[data-plant="${column}"]`)).toBe(value);
      await visit('/ask', { q: `上個月各產品的${METRICS[view.size.metric].name}` });
      const groups = Object.fromEntries([...document.querySelectorAll('#groups tbody tr')].map((row) => [text('th', row), text('td', row)]));
      expect(lines.length).toBe(role === 'plant' ? 2 : 6);
      for (const [product, value] of lines) expect(value).toBe(groups[product]);
    }
  });

  test('每條產線的走勢最後一點等於表格，也等於直接計算的結果', () => {
    for (const line of allLines(factoryView(DEFAULT_GRANTS, 'finance', LAST_MONTH))) {
      const trend = productTrend(DEFAULT_GRANTS, 'finance', 'yield', LAST_MONTH, line.plant, line.product);
      const direct = answer(DEFAULT_GRANTS, 'finance', {
        metrics: ['yield'],
        from: LAST_MONTH,
        to: LAST_MONTH,
        plants: [line.plant],
        groupBy: 'product',
      });
      expect(trend.points.at(-1)!.value).toBe(line.now);
      expect(direct.metrics[0].groups!.find((g) => g.key === line.product)!.value).toBe(line.now);
    }
  });
});

describe('看不到的數字，圖和 3D 也不洩漏', () => {
  test('給 3D 的資料裡，範圍外的廠沒有產線，遮蔽的產線沒有數字', () => {
    const own = factoryView(DEFAULT_GRANTS, 'plant', LAST_MONTH);
    for (const plant of own.plants) expect(plant).toMatchObject({ visible: plant.id === 'P2', lines: plant.id === 'P2' ? [{}, {}] : [] });

    const steward = factoryView(DEFAULT_GRANTS, 'steward', LAST_MONTH);
    expect(allLines(steward)).toHaveLength(6);
    for (const line of allLines(steward)) expect(line).toMatchObject({ size: null, now: null, base: null, gap: null, light: 'none' });

    const hidden = factoryView(masked('plant'), 'plant', LAST_MONTH);
    for (const line of allLines(hidden)) expect(line.size).toBeNull();
    expect(hidden.size.status).toBe('masked');
  });

  test('業務看不到生產資料，改看出貨數量和準交率', () => {
    const view = factoryView(DEFAULT_GRANTS, 'sales', LAST_MONTH, 'yield');
    expect(view.size.metric).toBe('shipQty');
    expect(view.watch.metric).toBe('otd');
    const europe = answer(DEFAULT_GRANTS, 'sales', { metrics: ['shipQty'], from: LAST_MONTH, to: LAST_MONTH, plants: [], groupBy: 'product' });
    for (const line of allLines(view)) expect(line.size).toBe(europe.metrics[0].groups!.find((g) => g.key === line.product)?.value ?? null);
  });

  test('廠長的總覽和月報表裡，找不到其他廠的任何數字', async () => {
    const others = allLines(factoryView(DEFAULT_GRANTS, 'finance', LAST_MONTH)).filter((line) => line.plant !== 'P2');
    for (const path of ['/overview', '/report', '/ask']) {
      await visit(path);
      const page = document.querySelector('#main')!.innerHTML;
      for (const line of others) {
        expect(page).not.toContain(line.size!.toLocaleString('en-US'));
        expect(page).not.toContain(line.product);
      }
    }
  });

  test('不能看的指標沒有圖，只有原因；遮蔽的也一樣', async () => {
    for (const role of ROLE_IDS) {
      store.setRole(role);
      await visit('/report');
      for (const metric of METRIC_IDS) {
        const open = monthTrend(DEFAULT_GRANTS, role, metric, LAST_MONTH).status === 'ok';
        expect(document.querySelectorAll(`#trend-${metric}`)).toHaveLength(open ? 1 : 0);
      }
      const locked = METRIC_IDS.filter((metric) => monthTrend(DEFAULT_GRANTS, role, metric, LAST_MONTH).status !== 'ok');
      expect(document.querySelectorAll('#report-charts .is-locked')).toHaveLength(locked.length);
      for (const metric of locked) expect(monthTrend(DEFAULT_GRANTS, role, metric, LAST_MONTH).points).toEqual([]);
    }
  });

  test('資料管理員把產量改成遮蔽，廠長的圖立刻只剩位置', async () => {
    const before = text('#plan-P2-A .plan-size');
    expect(before).toMatch(/^[\d,]+ 件$/);
    store.setRole('steward');
    expect(store.setGrant('plant', 'production', 'mask')).toBe(true);
    store.setRole('plant');
    await visit('/overview');
    expect(text('#plan-P2-A .plan-size')).toBe('＊＊＊');
    expect(document.querySelector('#plan-P2-A .fill')).toBeNull();
    expect(document.querySelector('#main')!.innerHTML).not.toContain(before);
  });
});

describe('三色燈', () => {
  test('剛好在門檻上就亮，用畫面上看到的小數一位來比', () => {
    expect(lightOf('yield', null)).toBe('none');
    expect(lightOf('yield', 3)).toBe('ok');
    expect(lightOf('yield', -0.94)).toBe('ok');
    expect(lightOf('yield', -0.96)).toBe('watch');
    expect(lightOf('yield', -1.94)).toBe('watch');
    expect(lightOf('yield', -1.96)).toBe('alert');
    expect(lightOf('otd', -14)).toBe('ok');
    expect(lightOf('otd', -30)).toBe('alert');
  });

  test('最該先看的排第一，標題講的就是那一條', () => {
    const view = factoryView(DEFAULT_GRANTS, 'finance', LAST_MONTH);
    const [first] = worstFirst(view);
    expect(first).toMatchObject({ product: '幫浦模組', light: 'alert' });
    expect(headline(view)).toContain('幫浦模組');
    expect(headline(factoryView(DEFAULT_GRANTS, 'steward', LAST_MONTH))).toContain('看不到');
  });

  test('每個月、每種身分、每個指標都算得出來，沒有 NaN', () => {
    for (const role of ROLE_IDS)
      for (const month of ['2025-07', '2026-01', LAST_MONTH])
        for (const watch of WATCH_IDS) {
          const view = factoryView(DEFAULT_GRANTS, role, month, watch);
          expect(JSON.stringify(view)).not.toContain('NaN');
          expect(headline(view)).not.toMatch(/undefined|NaN/);
        }
  });
});

describe('工廠總覽的操作', () => {
  test('不支援 WebGL 時給平面圖並寫明原因，不留空白的畫布', () => {
    expect(document.querySelector('#scene-plan .plan')).not.toBeNull();
    expect(document.querySelector('canvas')).toBeNull();
    expect(text('#mode-note')).toContain('不能顯示 3D');
  });

  test('點一條產線，右邊換成那一條；月份滑桿一動，全部一起換', () => {
    store.setRole('finance');
    document.querySelector<HTMLElement>('#plan-P1-B')!.click();
    expect(text('#line-title')).toBe('固定支架');
    expect(document.querySelector('#plan-P1-B')!.getAttribute('aria-pressed')).toBe('true');

    const slider = document.querySelector<HTMLInputElement>('#month')!;
    const sizes = text('#lines');
    slider.value = '0';
    slider.dispatchEvent(new Event('input', { bubbles: true }));
    expect(text('#month-name')).toBe('2025 年 7 月');
    expect(text('#overview-head')).toContain('2025 年 7 月');
    expect(text('#lines')).not.toBe(sizes);
    expect(text('#line-title')).toBe('固定支架');
    slider.value = slider.max;
    slider.dispatchEvent(new Event('input', { bubbles: true }));
  });

  test('換身分後，原本選的產線看不到了就改選看得到的', () => {
    store.setRole('finance');
    document.querySelector<HTMLElement>('#plan-P3-A')!.click();
    expect(text('#line-title')).toBe('控制板');
    store.setRole('plant');
    expect(['小型馬達', '幫浦模組']).toContain(text('#line-title'));
    expect(text('#main')).not.toContain('控制板');
  });

  test('播放中離開頁面會停下來', async () => {
    document.querySelector<HTMLElement>('#play')!.click();
    expect(text('#play')).toBe('停');
    const month = text('#month-name');
    await visit('/ask');
    await new Promise((resolve) => setTimeout(resolve, 1000));
    await visit('/overview');
    expect(text('#play')).toBe('逐月播放');
    expect(text('#month-name')).toBe(month);
    const slider = document.querySelector<HTMLInputElement>('#month')!;
    slider.value = slider.max;
    slider.dispatchEvent(new Event('input', { bubbles: true }));
  });
});

describe('座標軸', () => {
  test('數量從 0 開始；百分比只放大到看得出差距，不超過 100%', () => {
    expect(axisFor('output', [900, 1200]).min).toBe(0);
    const rate = axisFor('yield', [0.91, 0.96]);
    expect(rate.min).toBeGreaterThan(0.8);
    expect(rate.min).toBeLessThanOrEqual(0.91);
    expect(rate.max).toBeGreaterThanOrEqual(0.96);
    expect(axisFor('otd', [0.7, 1]).max).toBe(1);
    for (const metric of METRIC_IDS) {
      const values = monthTrend(DEFAULT_GRANTS, 'finance', metric, LAST_MONTH, 23).points.map((p) => p.value!);
      const axis = axisFor(metric, values);
      expect(Math.min(...values)).toBeGreaterThanOrEqual(axis.min);
      expect(Math.max(...values)).toBeLessThanOrEqual(axis.max);
      expect(axis.ticks.length).toBeGreaterThanOrEqual(3);
      expect(axis.ticks.length).toBeLessThanOrEqual(7);
    }
  });

  test('短寫法', () => {
    expect(shortValue('output', 13543)).toBe('1.4 萬');
    expect(shortValue('yield', 0.951)).toBe('95.1%');
    expect(shortValue('revenue', 81148880)).toBe('8114.9 萬');
  });

  test('走勢不會超出有資料的第一個月', () => {
    expect(monthTrend(DEFAULT_GRANTS, 'finance', 'output', '2025-03').points.map((p) => p.month)).toEqual([FIRST_MONTH, '2025-02', '2025-03']);
  });
});
