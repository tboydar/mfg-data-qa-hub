// 廠區圖要的資料：三座廠、六條產線，這個月做了多少、三色燈亮哪一色。
// 3D 和平面圖都只吃這一份。看不到的廠沒有產線資料，遮蔽的產線沒有數字，所以圖不會洩漏。

import { PRODUCTS } from '../data/model.ts';
import { LAST_MONTH, type MetricId, PLANT_IDS, type PlantId } from '../shared/vocab.ts';
import { allowedPlants, type Grants, type RoleId } from './access.ts';
import type { MetricAnswer, Status } from './engine.ts';
import { shiftMonth } from './period.ts';
import { look } from './series.ts';

/** 三色燈可以看的指標，照順序找第一個這個身分看得到的。 */
export const WATCH_IDS = ['yield', 'utilization', 'otd'] as const satisfies readonly MetricId[];
export type WatchId = (typeof WATCH_IDS)[number];

/** 比前 6 個月低多少百分點算留意（黃燈）、異常（紅燈）。準交率一個月只有幾張單，跳動大，所以放寬。 */
export const WATCH_RULES: Record<WatchId, { watch: number; alert: number }> = {
  yield: { watch: 1, alert: 2 },
  utilization: { watch: 4, alert: 6 },
  otd: { watch: 15, alert: 30 },
};
export const BASE_MONTHS = 6;

/** none＝沒有燈號：遮蔽、不能看，或那個月沒有資料。 */
export type Light = 'ok' | 'watch' | 'alert' | 'none';

export interface LineView {
  id: string;
  plant: PlantId;
  line: string;
  product: string;
  size: number | null;
  now: number | null;
  base: number | null;
  /** 和前 6 個月差幾個百分點。 */
  gap: number | null;
  light: Light;
}

export interface PlantView {
  id: PlantId;
  /** 不在身分範圍內的廠：lines 是空的，畫面只畫一塊灰色的建築。 */
  visible: boolean;
  lines: LineView[];
}

export interface FactoryView {
  month: string;
  base: { from: string; to: string };
  size: { metric: MetricId; status: Status };
  watch: { metric: WatchId; status: Status; reason: string | null };
  /** 疊高的每一層代表多少件。 */
  layer: number;
  plants: PlantView[];
}

export function lightOf(metric: WatchId, gap: number | null): Light {
  if (gap === null) return 'none';
  // 先取到畫面上寫的小數一位再比，才不會寫著低 2.0 卻沒有亮紅燈
  const drop = -Math.round(gap * 10) / 10;
  const rule = WATCH_RULES[metric];
  return drop >= rule.alert ? 'alert' : drop >= rule.watch ? 'watch' : 'ok';
}

const niceLayer = (max: number): number => [50, 100, 200, 500, 1000, 2000, 5000].find((step) => max / step <= 18) ?? 10000;

export function factoryView(grants: Grants, role: RoleId, month: string, wanted: WatchId | null = null): FactoryView {
  const visible = (id: PlantId): boolean => allowedPlants(role, [])?.includes(id) ?? true;
  const seen = PLANT_IDS.filter(visible);
  const status = (metric: MetricId): Status => look(grants, role, metric, month, month).status;

  const size = status('output') === 'denied' ? 'shipQty' : 'output';
  const readable = WATCH_IDS.filter((id) => status(id) === 'ok');
  const watch = wanted && readable.includes(wanted) ? wanted : (readable[0] ?? wanted ?? WATCH_IDS[0]);
  const base = { from: shiftMonth(month, -BASE_MONTHS), to: shiftMonth(month, -1) };

  const byProduct = (metric: MetricId, from: string, to: string, plant: PlantId): Map<string, number | null> =>
    new Map(look(grants, role, metric, from, to, [plant], 'product').groups?.map((g) => [g.key, g.value]));

  const peak = Math.max(1, ...seen.flatMap((plant) => [...byProduct(size, LAST_MONTH, LAST_MONTH, plant).values()].map((v) => v ?? 0)));

  const plants = PLANT_IDS.map((id): PlantView => {
    if (!visible(id)) return { id, visible: false, lines: [] };
    const sizes = byProduct(size, month, month, id);
    const nows = byProduct(watch, month, month, id);
    const bases = byProduct(watch, base.from, base.to, id);
    return {
      id,
      visible: true,
      lines: PRODUCTS.filter((p) => p.plant === id).map((p) => {
        const now = nows.get(p.name) ?? null;
        const before = bases.get(p.name) ?? null;
        const gap = now === null || before === null ? null : (now - before) * 100;
        return {
          id: `${id}-${p.line[0]}`,
          plant: id,
          line: p.line,
          product: p.name,
          size: sizes.get(p.name) ?? null,
          now,
          base: before,
          gap,
          light: lightOf(watch, gap),
        };
      }),
    };
  });

  const total: MetricAnswer = look(grants, role, watch, month, month);
  return {
    month,
    base,
    size: { metric: size, status: status(size) },
    watch: { metric: watch, status: total.status, reason: total.reason },
    layer: niceLayer(peak),
    plants,
  };
}

export const allLines = (view: FactoryView): LineView[] => view.plants.flatMap((p) => p.lines);

const RANK: Record<Light, number> = { alert: 0, watch: 1, ok: 2, none: 3 };

/** 最該先看的產線：先比燈號，同一個燈號比掉得多的。 */
export const worstFirst = (view: FactoryView): LineView[] =>
  allLines(view).sort((a, b) => RANK[a.light] - RANK[b.light] || (a.gap ?? 0) - (b.gap ?? 0));
