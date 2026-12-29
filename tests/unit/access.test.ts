import { describe, expect, test } from 'bun:test';
import { rawTables } from '../../src/data/factory.ts';
import { TABLE_IDS, TABLES } from '../../src/data/model.ts';
import { checkGrants, DEFAULT_GRANTS, MASK, ROLE_IDS, readTable } from '../../src/domain/access.ts';
import { FIRST_MONTH, LAST_MONTH } from '../../src/shared/vocab.ts';

const everything = { from: FIRST_MONTH, to: LAST_MONTH, plants: [] };

describe('資料權限', () => {
  test('不可看的欄位整欄不存在，遮蔽的欄位只剩遮蔽符號', () => {
    for (const role of ROLE_IDS) {
      for (const id of TABLE_IDS) {
        const slice = readTable(DEFAULT_GRANTS, role, id, everything);
        for (const row of slice.rows) {
          for (const { column, grant } of slice.columns) {
            if (grant === 'deny') expect(row).not.toHaveProperty(column.id);
            if (grant === 'mask') expect(row[column.id]).toBe(MASK);
          }
        }
      }
    }
  });

  test('二廠廠長拿到的每一列都是二廠', () => {
    for (const id of TABLE_IDS) {
      const { rows } = readTable(DEFAULT_GRANTS, 'plant', id, everything);
      expect(rows.length).toBeGreaterThan(0);
      expect(new Set(rows.map((row) => row.plant))).toEqual(new Set(['P2']));
    }
  });

  test('歐洲區業務只拿得到歐洲的出貨和客訴，沒有地區欄位的工單整張不給', () => {
    for (const id of ['erp_shipments', 'qms_complaints'] as const) {
      const { rows } = readTable(DEFAULT_GRANTS, 'sales', id, everything);
      expect(rows.length).toBeGreaterThan(0);
      expect(new Set(rows.map((row) => row.region))).toEqual(new Set(['歐洲']));
    }
    const orders = readTable(DEFAULT_GRANTS, 'sales', 'mes_work_orders', everything);
    expect(orders.rows).toHaveLength(0);
    expect(orders.blocked).toContain('沒有地區欄位');
  });

  test('財務看得到全部的列', () => {
    for (const id of TABLE_IDS) expect(readTable(DEFAULT_GRANTS, 'finance', id, everything).rows).toHaveLength(rawTables()[id].length);
  });

  test('完整資料只有 access.ts 會讀，其他程式都拿不到沒篩過的資料', async () => {
    const readers: string[] = [];
    for await (const file of new Bun.Glob('src/**/*.ts').scan('.')) {
      if (file !== 'src/data/factory.ts' && (await Bun.file(file).text()).includes('rawTables')) readers.push(file);
    }
    expect(readers).toEqual(['src/domain/access.ts']);
  });

  test('權限設定缺一格或寫錯，整份不採用', () => {
    expect(checkGrants(DEFAULT_GRANTS)).toEqual(DEFAULT_GRANTS);
    const missing = structuredClone(DEFAULT_GRANTS) as unknown as Record<string, Record<string, unknown>>;
    delete missing.sales.cost;
    expect(checkGrants(missing)).toBeNull();
    const wrong = structuredClone(DEFAULT_GRANTS) as unknown as Record<string, Record<string, unknown>>;
    wrong.sales.cost = 'all';
    expect(checkGrants(wrong)).toBeNull();
    expect(checkGrants(null)).toBeNull();
  });

  test('每個欄位都標了資料類別，或明確寫成識別用', () => {
    for (const id of TABLE_IDS) for (const column of TABLES[id].columns) expect(column.cls === null || column.cls in DEFAULT_GRANTS.plant).toBe(true);
  });
});
