import { describe, expect, test } from 'bun:test';
import { rawTables } from '../../src/data/factory.ts';
import { DEFAULT_GRANTS, type ROLE_IDS } from '../../src/domain/access.ts';
import { answer, metricAt } from '../../src/domain/engine.ts';
import { METRICS } from '../../src/domain/metrics.ts';
import { monthsBetween } from '../../src/domain/period.ts';
import type { StructuredQuery } from '../../src/shared/query.ts';
import { FIRST_MONTH, LAST_MONTH, METRIC_IDS, PLANT_IDS } from '../../src/shared/vocab.ts';

const query = (part: Partial<StructuredQuery>): StructuredQuery => ({
  metrics: ['output'],
  from: LAST_MONTH,
  to: LAST_MONTH,
  plants: [],
  groupBy: null,
  ...part,
});
const statuses = (role: (typeof ROLE_IDS)[number], part: Partial<StructuredQuery>): string[] =>
  answer(DEFAULT_GRANTS, role, query(part)).metrics.map((m) => m.status);

describe('同一題，不同身分', () => {
  const metrics: StructuredQuery['metrics'] = ['output', 'yield', 'revenue', 'margin'];

  test('廠長看得到產量和良率，看不到金額和毛利', () => {
    expect(statuses('plant', { metrics, plants: ['P2'] })).toEqual(['ok', 'ok', 'denied', 'denied']);
  });
  test('財務四個都看得到', () => {
    expect(statuses('finance', { metrics, plants: ['P2'] })).toEqual(['ok', 'ok', 'ok', 'ok']);
  });
  test('業務只看得到出貨金額，而且只算歐洲客戶', () => {
    const result = answer(DEFAULT_GRANTS, 'sales', query({ metrics, plants: ['P2'] }));
    expect(result.metrics.map((m) => m.status)).toEqual(['denied', 'denied', 'ok', 'denied']);
    expect(result.scopeNote).toContain('歐洲');
    const expected = rawTables()
      .erp_shipments.filter((row) => row.plant === 'P2' && row.region === '歐洲' && String(row.shipped_on).startsWith(LAST_MONTH))
      .reduce((total, row) => total + (row.amount as number), 0);
    expect(result.metrics[2].value).toBe(expected);
  });
  test('資料管理員知道有這些指標，但看不到任何營運數字', () => {
    for (const item of answer(DEFAULT_GRANTS, 'steward', query({ metrics: [...METRIC_IDS] })).metrics) {
      expect(item.status).toBe('masked');
      expect([item.value, item.previous, item.groups]).toEqual([null, null, null]);
      expect(item.parts).toHaveLength(0);
      expect(item.alternatives).toHaveLength(0);
    }
  });
  test('不能看的指標不帶任何數字，也沒有執行查詢', () => {
    const [item] = answer(DEFAULT_GRANTS, 'plant', query({ metrics: ['margin'] })).metrics;
    expect([item.value, item.previous, item.groups, item.sql]).toEqual([null, null, null, null]);
    expect(item.slices).toHaveLength(0);
    expect(item.blockedBy).toEqual(['售價與金額', '成本']);
  });
  test('廠長問別的廠會被擋，問全部只算自己的廠並說明', () => {
    expect(statuses('plant', { plants: ['P1'] })).toEqual(['denied']);
    const all = answer(DEFAULT_GRANTS, 'plant', query({}));
    expect(all.scopeNote).toContain('只算二廠');
    expect(all.metrics[0].value).toBe(metricAt(DEFAULT_GRANTS, 'finance', 'output', LAST_MONTH, LAST_MONTH, ['P2']).value);
  });
});

describe('數字對得起來', () => {
  test('可加總的指標，各廠、各月、各產品、各客戶加起來都等於合計', () => {
    for (const metric of ['output', 'shipQty', 'revenue', 'cost', 'complaints'] as const) {
      for (const groupBy of ['plant', 'month', 'product', 'customer', 'region'] as const) {
        const item = metricAt(DEFAULT_GRANTS, 'finance', metric, '2026-06', LAST_MONTH, [], groupBy);
        if (!item.groups) {
          expect(item.groupNote).toContain('只能給合計');
          continue;
        }
        expect(item.groups.reduce((total, g) => total + (g.value ?? 0), 0)).toBeCloseTo(item.value!, 2);
      }
    }
  });

  test('毛利率等於（出貨金額 − 銷貨成本）÷ 出貨金額，三個指標分開問也一致', () => {
    for (const plant of PLANT_IDS) {
      const at = (id: 'revenue' | 'cost' | 'margin'): number => metricAt(DEFAULT_GRANTS, 'finance', id, LAST_MONTH, LAST_MONTH, [plant]).value!;
      expect(at('margin')).toBeCloseTo((at('revenue') - at('cost')) / at('revenue'), 10);
    }
  });

  test('比率類指標都落在 0 到 1 之間，每個月每個廠都算得出來', () => {
    for (const month of monthsBetween(FIRST_MONTH, LAST_MONTH)) {
      for (const plant of PLANT_IDS) {
        for (const item of answer(DEFAULT_GRANTS, 'finance', query({ metrics: [...METRIC_IDS], from: month, to: month, plants: [plant] })).metrics) {
          expect(item.status).toBe('ok');
          if (METRICS[item.metric].unit === '%') expect(item.value! > 0 && item.value! <= 1).toBe(true);
        }
      }
    }
  });

  test('前期的值就是單獨問前期得到的值，沒有前期就回 null', () => {
    const now = metricAt(DEFAULT_GRANTS, 'finance', 'revenue', '2026-09', '2026-11');
    expect(now.previous).toBe(metricAt(DEFAULT_GRANTS, 'finance', 'revenue', '2026-06', '2026-08').value);
    expect(metricAt(DEFAULT_GRANTS, 'finance', 'revenue', FIRST_MONTH, FIRST_MONTH).previous).toBeNull();
  });

  test('沒有客訴的月份是 0 件，按月拆時那個月也會列出來', () => {
    const item = metricAt(DEFAULT_GRANTS, 'finance', 'complaints', FIRST_MONTH, LAST_MONTH, ['P3'], 'month');
    expect(item.groups).toHaveLength(monthsBetween(FIRST_MONTH, LAST_MONTH).length);
    const quiet = item.groups!.find((g) => g.value === 0);
    expect(quiet).toBeDefined();
    const alone = metricAt(DEFAULT_GRANTS, 'finance', 'complaints', quiet!.key, quiet!.key, ['P3']);
    expect([alone.status, alone.value]).toEqual(['ok', 0]);
  });

  test('示範情節成立：二廠 11 月的良率和毛利率都比 9 月低', () => {
    for (const metric of ['yield', 'margin'] as const) {
      const at = (month: string): number => metricAt(DEFAULT_GRANTS, 'finance', metric, month, month, ['P2']).value!;
      expect(at('2026-11')).toBeLessThan(at('2026-09'));
    }
  });
});
