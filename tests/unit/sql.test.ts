import { Database } from 'bun:sqlite';
import { describe, expect, test } from 'bun:test';
import { rawTables } from '../../src/data/factory.ts';
import { TABLE_IDS, TABLES } from '../../src/data/model.ts';
import { DEFAULT_GRANTS, ROLE_IDS } from '../../src/domain/access.ts';
import { answer } from '../../src/domain/engine.ts';
import { GROUP_IDS, METRIC_IDS } from '../../src/shared/vocab.ts';

const db = new Database(':memory:');
for (const id of TABLE_IDS) {
  const columns = TABLES[id].columns.map((c) => c.id);
  db.run(`CREATE TABLE ${id} (${TABLES[id].columns.map((c) => `${c.id} ${c.numeric ? 'NUMERIC' : 'TEXT'}`).join(', ')})`);
  const insert = db.prepare(`INSERT INTO ${id} VALUES (${columns.map(() => '?').join(', ')})`);
  db.transaction(() => {
    for (const row of rawTables()[id]) insert.run(...columns.map((c) => row[c]));
  })();
}

describe('畫面上的 SQL', () => {
  test('放進 SQLite 執行，每個指標、身分、拆法的結果都和畫面的數字相同', () => {
    let compared = 0;
    for (const role of ROLE_IDS) {
      for (const groupBy of [null, ...GROUP_IDS]) {
        for (const [from, to] of [
          ['2026-11', '2026-11'],
          ['2025-12', '2026-02'],
        ]) {
          for (const item of answer(DEFAULT_GRANTS, role, { metrics: [...METRIC_IDS], from, to, plants: [], groupBy }).metrics) {
            if (item.status !== 'ok') continue;
            const rows = db.query(item.sql!).all() as { label?: string; value: number }[];
            if (item.groups) {
              const bySql = new Map(rows.map((row) => [row.label, row.value]));
              for (const group of item.groups) expect(bySql.get(group.key) ?? 0).toBeCloseTo(group.value!, 4);
            } else {
              expect(rows).toHaveLength(1);
              expect(rows[0].value).toBeCloseTo(item.value!, 4);
            }
            compared += 1;
          }
        }
      }
    }
    expect(compared).toBeGreaterThan(150);
  });
});
