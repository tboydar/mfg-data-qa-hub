// 把同一個查詢寫成 SQL，讓看的人可以拿去自己的資料庫比對。
// 這個 Demo 沒有資料庫，畫面上的數字是 engine.ts 算的；
// tests/unit/sql.test.ts 會把同一份資料放進 SQLite 執行這裡產生的 SQL，確認兩邊的結果相同。

import { TABLES } from '../data/model.ts';
import type { StructuredQuery } from '../shared/query.ts';
import type { GroupId } from '../shared/vocab.ts';
import { allowedPlants, ROLES, type RoleId } from './access.ts';
import type { Metric } from './metrics.ts';
import { lastDay } from './period.ts';

const list = (values: readonly string[]): string => values.map((v) => `'${v}'`).join(', ');

export function groupExpression(metric: Metric, groupBy: GroupId): string {
  return groupBy === 'month' ? `substr(t.${TABLES[metric.main].dateColumn}, 1, 7)` : `t.${groupBy}`;
}

export function toSql(metric: Metric, role: RoleId, query: StructuredQuery, groupBy: GroupId | null): string {
  const table = TABLES[metric.main];
  const plants = allowedPlants(role, query.plants);
  const regions = ROLES[role].regions;
  const where = [`t.${table.dateColumn} BETWEEN '${query.from}-01' AND '${lastDay(query.to)}'`];
  if (plants) where.push(`t.plant IN (${list(plants)})`);
  if (regions && table.region === 'column') where.push(`t.region IN (${list(regions)})`);

  const group = groupBy ? groupExpression(metric, groupBy) : null;
  const ranked = groupBy !== 'plant' && groupBy !== 'month';
  return [
    `SELECT ${group ? `${group} AS label, ` : ''}${metric.sql.select} AS value`,
    `FROM ${table.id} t`,
    metric.sql.join,
    `WHERE ${where.join('\n  AND ')}`,
    group && `GROUP BY ${group}`,
    group && `ORDER BY ${ranked ? 'value DESC' : 'label'}`,
  ]
    .filter(Boolean)
    .join('\n');
}
