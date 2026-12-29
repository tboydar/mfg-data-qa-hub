// 回答一個結構化查詢：先讀篩過權限的資料，再用指標口徑計算。
// 這裡不知道問題原本怎麼寫，也不知道是規則還是模型讀的，所以讀題的方式影響不到數字。

import { DATA_CLASSES, type Row, TABLES, type TableId } from '../data/model.ts';
import type { StructuredQuery } from '../shared/query.ts';
import { GROUP_WORDS, type GroupId, type MetricId, PLANT_IDS, PLANT_WORDS, type PlantId } from '../shared/vocab.ts';
import { allowedPlants, type Grants, grantOf, ROLES, type RoleId, readTable, type Slice } from './access.ts';
import { METRICS, type Metric, type Part, type Tables } from './metrics.ts';
import { monthsBetween, previousPeriod } from './period.ts';
import { toSql } from './sql.ts';

/** ok＝有數字；masked＝知道有這個指標但數字遮起來；denied＝不能看；empty＝範圍內沒有資料。 */
export type Status = 'ok' | 'masked' | 'denied' | 'empty';

export interface GroupValue {
  key: string;
  label: string;
  value: number | null;
}

export interface Alternative {
  name: string;
  usedBy: string;
  how: string;
  value: number | null;
}

export interface MetricAnswer {
  metric: MetricId;
  status: Status;
  /** status 不是 ok 的時候，給人看的原因。 */
  reason: string | null;
  /** 缺了哪些資料類別的權限。畫面空間小的時候只寫這個。 */
  blockedBy: string[];
  value: number | null;
  parts: Part[];
  previous: number | null;
  groups: GroupValue[] | null;
  /** 問題要求拆開、但這個指標拆不了的原因。 */
  groupNote: string | null;
  alternatives: Alternative[];
  slices: Slice[];
  /** 真正執行的查詢。不能看的指標沒有查，所以是 null。 */
  sql: string | null;
}

export interface Answer {
  role: RoleId;
  query: StructuredQuery;
  metrics: MetricAnswer[];
  /** 問的範圍比身分看得到的範圍大時，說明實際用了哪個範圍。 */
  scopeNote: string | null;
}

function groupKey(metric: Metric, groupBy: GroupId, row: Row): string {
  return groupBy === 'month' ? String(row[TABLES[metric.main].dateColumn]).slice(0, 7) : String(row[groupBy]);
}

const groupLabel = (groupBy: GroupId, key: string): string => (groupBy === 'plant' ? PLANT_WORDS[key as PlantId].name : key);

/** 這個指標能不能照問題要求的方式拆。能拆回 null，不能拆回原因。 */
function whyNotGroup(metric: Metric, groupBy: GroupId, grants: Grants, role: RoleId): string | null {
  if (groupBy === 'month') return null;
  const table = TABLES[metric.main];
  const column = table.columns.find((c) => c.id === groupBy);
  const name = GROUP_WORDS[groupBy].name;
  if (!column) return `${table.name}沒有${name}欄位，只能給合計`;
  return grantOf(grants, role, column) === 'read' ? null : `你的身分看不到${name}，只給合計`;
}

/** 客訴按月、按廠拆時，沒有客訴的那一格要寫 0，不能整列消失。 */
function emptyKeys(groupBy: GroupId, role: RoleId, query: StructuredQuery): string[] {
  if (groupBy === 'month') return monthsBetween(query.from, query.to);
  if (groupBy === 'plant') return allowedPlants(role, query.plants) ?? [...PLANT_IDS];
  return [];
}

function answerMetric(grants: Grants, role: RoleId, query: StructuredQuery, id: MetricId): MetricAnswer {
  const metric = METRICS[id];
  const blank = {
    metric: id,
    blockedBy: [] as string[],
    value: null,
    parts: [],
    previous: null,
    groups: null,
    groupNote: null,
    alternatives: [],
    slices: [],
    sql: null,
  };

  // 1. 欄位權限：缺一欄就不算
  const classes = metric.needs.flatMap(({ table, columns }) =>
    columns.map((columnId) => {
      const column = TABLES[table].columns.find((c) => c.id === columnId)!;
      return { cls: column.cls, grant: grantOf(grants, role, column) };
    }),
  );
  const denied = [...new Set(classes.filter((c) => c.grant === 'deny' && c.cls).map((c) => DATA_CLASSES[c.cls!].name))];
  if (denied.length) return { ...blank, status: 'denied', blockedBy: denied, reason: `要用到「${denied.join('、')}」，${ROLES[role].name}不能看` };

  // 2. 列權限：廠別完全不在範圍內，或這張表沒辦法照身分的範圍篩
  if (allowedPlants(role, query.plants)?.length === 0) {
    return { ...blank, status: 'denied', reason: `${ROLES[role].name}${ROLES[role].scopeText}` };
  }
  const read = (from: string, to: string): Slice[] =>
    metric.needs.map(({ table }) => readTable(grants, role, table, { from, to, plants: query.plants }));
  const slices = read(query.from, query.to);
  const blocked = slices.find((slice) => slice.blocked);
  if (blocked) return { ...blank, status: 'denied', reason: blocked.blocked };

  const groupNote = query.groupBy ? whyNotGroup(metric, query.groupBy, grants, role) : null;
  const groupBy = groupNote ? null : query.groupBy;
  const sql = toSql(metric, role, query, groupBy);

  const masked = [...new Set(classes.filter((c) => c.grant === 'mask' && c.cls).map((c) => DATA_CLASSES[c.cls!].name))];
  if (masked.length)
    return { ...blank, slices, sql, status: 'masked', blockedBy: masked, reason: `「${masked.join('、')}」對${ROLES[role].name}遮蔽` };

  // 3. 計算
  const tablesOf = (list: Slice[]): Tables => Object.fromEntries(list.map((slice) => [slice.table, slice.rows]));
  const compute = (tables: Tables): { parts: Part[]; value: number | null } => {
    // 客訴 0 件是一個有意義的答案，不是沒有資料
    if (!tables[metric.main]?.length && id !== 'complaints') return { parts: [], value: null };
    const parts = metric.parts(tables);
    return { parts, value: metric.value(parts) };
  };
  const tables = tablesOf(slices);
  const { parts, value } = compute(tables);
  if (value === null) return { ...blank, slices, sql, status: 'empty', reason: '這個範圍沒有資料' };

  let groups: GroupValue[] | null = null;
  if (groupBy) {
    const buckets = new Map<string, Row[]>(id === 'complaints' ? emptyKeys(groupBy, role, query).map((key) => [key, []]) : []);
    for (const row of tables[metric.main]!) {
      const key = groupKey(metric, groupBy, row);
      const bucket = buckets.get(key);
      if (bucket) bucket.push(row);
      else buckets.set(key, [row]);
    }
    groups = [...buckets].map(([key, rows]) => ({ key, label: groupLabel(groupBy, key), value: compute({ ...tables, [metric.main]: rows }).value }));
    if (groupBy === 'plant' || groupBy === 'month') groups.sort((a, b) => a.key.localeCompare(b.key));
    else groups.sort((a, b) => (b.value ?? 0) - (a.value ?? 0));
  }

  const before = previousPeriod(query.from, query.to);
  return {
    ...blank,
    status: 'ok',
    reason: null,
    value,
    parts,
    previous: before && compute(tablesOf(read(before.from, before.to))).value,
    groups,
    groupNote,
    alternatives: metric.alternatives.map((alt) => ({ name: alt.name, usedBy: alt.usedBy, how: alt.how, value: alt.value(tables) })),
    slices,
    sql,
  };
}

export function answer(grants: Grants, role: RoleId, query: StructuredQuery): Answer {
  const own = ROLES[role].plants;
  const wider = own && (query.plants.length === 0 || query.plants.some((p) => !own.includes(p))) && allowedPlants(role, query.plants)?.length;
  const notes = [
    wider && `問題的範圍比${ROLES[role].name}能看的大，只算${own.map((p) => PLANT_WORDS[p].name).join('、')}`,
    ROLES[role].regions && `只算${ROLES[role].regions.join('、')}客戶的部分`,
  ].filter(Boolean);
  return {
    role,
    query,
    metrics: query.metrics.map((id) => answerMetric(grants, role, query, id)),
    scopeNote: notes.length ? `${notes.join('；')}。` : null,
  };
}

/** 一個指標在某個條件下的值，給月報表和指標口徑頁用。走的是同一條路，不另外算。 */
export function metricAt(
  grants: Grants,
  role: RoleId,
  metric: MetricId,
  from: string,
  to: string,
  plants: PlantId[] = [],
  groupBy: GroupId | null = null,
): MetricAnswer {
  return answer(grants, role, { metrics: [metric], from, to, plants, groupBy }).metrics[0];
}

export const tablesUsed = (item: MetricAnswer): { table: TableId; rows: number }[] =>
  item.slices.map((s) => ({ table: s.table, rows: s.rows.length }));
