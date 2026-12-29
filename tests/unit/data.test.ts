import { describe, expect, test } from 'bun:test';
import { rawTables } from '../../src/data/factory.ts';
import { PRODUCTS, TABLE_IDS, TABLES } from '../../src/data/model.ts';
import { monthsBetween } from '../../src/domain/period.ts';
import { FIRST_MONTH, LAST_MONTH } from '../../src/shared/vocab.ts';

const tables = rawTables();
const monthOf = (value: unknown): string => String(value).slice(0, 7);

describe('虛構資料', () => {
  test('固定種子，每次產生的資料完全相同', () => {
    const digest = new Bun.CryptoHasher('sha256').update(JSON.stringify(tables)).digest('hex').slice(0, 16);
    // 改了產生規則這裡會變，更新這個值之前先確認畫面和文件寫的情節還成立
    expect(digest).toMatchInlineSnapshot(`"c13e19d219d9d538"`);
  });

  test('每一列的欄位都和資料模型寫的一樣', () => {
    for (const id of TABLE_IDS) {
      const columns = TABLES[id].columns.map((c) => c.id).sort();
      for (const row of tables[id]) expect(Object.keys(row).sort()).toEqual(columns);
    }
  });

  test('單號不重複，日期都在資料期間內', () => {
    for (const [id, no] of [
      ['mes_work_orders', 'wo_no'],
      ['erp_shipments', 'ship_no'],
      ['qms_complaints', 'complaint_no'],
    ] as const) {
      expect(new Set(tables[id].map((row) => row[no])).size).toBe(tables[id].length);
      for (const row of tables[id]) {
        const month = monthOf(row[TABLES[id].dateColumn]);
        expect(month >= FIRST_MONTH && month <= LAST_MONTH).toBe(true);
      }
    }
  });

  test('每個月每個產品，出貨數量不超過良品數', () => {
    for (const month of monthsBetween(FIRST_MONTH, LAST_MONTH)) {
      for (const product of PRODUCTS) {
        const total = (id: 'mes_work_orders' | 'erp_shipments', column: string): number =>
          tables[id]
            .filter((row) => row.product === product.name && monthOf(row[TABLES[id].dateColumn]) === month)
            .reduce((sum, row) => sum + (row[column] as number), 0);
        expect(total('erp_shipments', 'qty')).toBeLessThanOrEqual(total('mes_work_orders', 'good_qty'));
      }
    }
  });

  test('良品加報廢等於投入，金額等於數量乘單價，成本三項加總等於單位成本', () => {
    for (const row of tables.mes_work_orders) expect((row.good_qty as number) + (row.scrap_qty as number)).toBe(row.input_qty as number);
    for (const row of tables.erp_shipments) expect((row.qty as number) * (row.unit_price as number)).toBe(row.amount as number);
    for (const row of tables.erp_standard_costs) {
      expect((row.material as number) + (row.labor as number) + (row.overhead as number)).toBeCloseTo(row.unit_cost as number, 2);
    }
  });
});
