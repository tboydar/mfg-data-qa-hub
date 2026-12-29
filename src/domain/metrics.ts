// 指標口徑。每個指標只有一個定義：用哪張表、哪些欄位、怎麼算、誰負責。
// 問數據、月報表、指標口徑三個畫面都呼叫同一份定義，所以同一個條件在哪裡看都是同一個數字。

import type { Row, TableId } from '../data/model.ts';
import { METRIC_IDS, METRIC_WORDS, type MetricId } from '../shared/vocab.ts';

export type Tables = Partial<Record<TableId, Row[]>>;

export interface Part {
  label: string;
  unit: string;
  value: number;
}

export interface Alternative {
  name: string;
  usedBy: string;
  how: string;
  value: (tables: Tables) => number | null;
}

export interface Metric {
  id: MetricId;
  name: string;
  unit: '件' | '%' | '元';
  /** 主要的資料表：期間、廠別、拆法都看它。 */
  main: TableId;
  /** 計算會讀到的欄位。少任何一欄的權限，這個指標就不能給。 */
  needs: { table: TableId; columns: string[] }[];
  formula: string;
  parts: (tables: Tables) => Part[];
  value: (parts: Part[]) => number | null;
  /** 把數字代進公式的寫法。沒寫就是「第一項」或「第一項 ÷ 第二項」。 */
  work?: (numbers: string[]) => string;
  /** 等同的 SQL 片段，表別名固定是 t（主表）和 c（成本表）。 */
  sql: { select: string; join?: string };
  owner: string;
  since: string;
  rule: string;
  alternatives: Alternative[];
}

/** 加總一欄。遇到不是數字的值代表權限層漏了東西，寧可整個停下來也不要算出一個錯的數字。 */
function sum(rows: Row[] | undefined, column: string): number {
  let total = 0;
  for (const row of rows ?? []) {
    const value = row[column];
    if (typeof value !== 'number') throw new Error(`欄位 ${column} 不是數字，停止計算`);
    total += value;
  }
  return total;
}

const ratio = (a: number, b: number): number | null => (b === 0 ? null : a / b);
const first = (parts: Part[]): number | null => parts[0].value;
const divide = (parts: Part[]): number | null => ratio(parts[0].value, parts[1].value);

/** 出貨數量 × 當月該產品的單位標準成本。成本主檔缺一筆就停，不拿 0 去湊。 */
function costOfGoods(tables: Tables, pick: (row: Row) => number = (row) => row.unit_cost as number): number {
  const unit = new Map((tables.erp_standard_costs ?? []).map((row) => [`${row.month}|${row.plant}|${row.product}`, pick(row)]));
  let total = 0;
  for (const row of tables.erp_shipments ?? []) {
    const cost = unit.get(`${String(row.shipped_on).slice(0, 7)}|${row.plant}|${row.product}`);
    if (typeof cost !== 'number') throw new Error(`找不到 ${row.product} 的標準成本，停止計算`);
    total += (row.qty as number) * cost;
  }
  return total;
}

const COST_JOIN = 'JOIN erp_standard_costs c ON c.month = substr(t.shipped_on, 1, 7) AND c.plant = t.plant AND c.product = t.product';
const onTime = (rows: Row[] | undefined): number => (rows ?? []).filter((row) => String(row.shipped_on) <= String(row.due_on)).length;

const DEFINITIONS: Record<MetricId, Omit<Metric, 'id' | 'name'>> = {
  output: {
    unit: '件',
    main: 'mes_work_orders',
    needs: [{ table: 'mes_work_orders', columns: ['good_qty'] }],
    formula: '良品數加總',
    parts: (t) => [{ label: '良品數', unit: '件', value: sum(t.mes_work_orders, 'good_qty') }],
    value: first,
    sql: { select: 'SUM(t.good_qty)' },
    owner: '生產管理',
    since: '2025-01',
    rule: '只算已結案工單的良品，報廢不算，重工後合格的算。',
    alternatives: [{ name: '投入數', usedBy: '現場日報', how: '投入數加總，含報廢', value: (t) => sum(t.mes_work_orders, 'input_qty') }],
  },
  yield: {
    unit: '%',
    main: 'mes_work_orders',
    needs: [{ table: 'mes_work_orders', columns: ['good_qty', 'input_qty'] }],
    formula: '良品數 ÷ 投入數',
    parts: (t) => [
      { label: '良品數', unit: '件', value: sum(t.mes_work_orders, 'good_qty') },
      { label: '投入數', unit: '件', value: sum(t.mes_work_orders, 'input_qty') },
    ],
    value: divide,
    sql: { select: '1.0 * SUM(t.good_qty) / SUM(t.input_qty)' },
    owner: '品質管理',
    since: '2025-07',
    rule: '先加總再相除，大工單的影響比小工單大。重工後合格算良品。',
    alternatives: [
      {
        name: '一次良率',
        usedBy: '製程工程',
        how: '（良品數 − 重工數）÷ 投入數',
        value: (t) => ratio(sum(t.mes_work_orders, 'good_qty') - sum(t.mes_work_orders, 'rework_qty'), sum(t.mes_work_orders, 'input_qty')),
      },
      {
        name: '工單平均良率',
        usedBy: '舊版週報',
        how: '每張工單先算良率，再取平均',
        value: (t) => {
          const rows = t.mes_work_orders ?? [];
          return ratio(
            rows.reduce((total, row) => total + (row.good_qty as number) / (row.input_qty as number), 0),
            rows.length,
          );
        },
      },
    ],
  },
  utilization: {
    unit: '%',
    main: 'mes_work_orders',
    needs: [{ table: 'mes_work_orders', columns: ['run_min', 'planned_min'] }],
    formula: '運轉分鐘 ÷ 計畫分鐘',
    parts: (t) => [
      { label: '運轉分鐘', unit: '分', value: sum(t.mes_work_orders, 'run_min') },
      { label: '計畫分鐘', unit: '分', value: sum(t.mes_work_orders, 'planned_min') },
    ],
    value: divide,
    sql: { select: '1.0 * SUM(t.run_min) / SUM(t.planned_min)' },
    owner: '生產管理',
    since: '2025-01',
    rule: '分母是排程的計畫時間，不是 24 小時。',
    alternatives: [],
  },
  shipQty: {
    unit: '件',
    main: 'erp_shipments',
    needs: [{ table: 'erp_shipments', columns: ['qty'] }],
    formula: '出貨數量加總',
    parts: (t) => [{ label: '出貨數量', unit: '件', value: sum(t.erp_shipments, 'qty') }],
    value: first,
    sql: { select: 'SUM(t.qty)' },
    owner: '出貨管理',
    since: '2025-01',
    rule: '以出貨日歸月，不看開票日。',
    alternatives: [],
  },
  otd: {
    unit: '%',
    main: 'erp_shipments',
    needs: [{ table: 'erp_shipments', columns: ['due_on'] }],
    formula: '準時出貨單數 ÷ 出貨單數',
    parts: (t) => [
      { label: '準時出貨單數', unit: '單', value: onTime(t.erp_shipments) },
      { label: '出貨單數', unit: '單', value: (t.erp_shipments ?? []).length },
    ],
    value: divide,
    sql: { select: '1.0 * SUM(CASE WHEN t.shipped_on <= t.due_on THEN 1 ELSE 0 END) / COUNT(*)' },
    owner: '出貨管理',
    since: '2026-01',
    rule: '出貨日不晚於客戶要求日算準時。以單數計，不以數量計。',
    alternatives: [
      {
        name: '數量準交率',
        usedBy: '業務報表',
        how: '準時出貨的數量 ÷ 全部出貨數量',
        value: (t) => {
          const rows = t.erp_shipments ?? [];
          return ratio(
            sum(
              rows.filter((row) => String(row.shipped_on) <= String(row.due_on)),
              'qty',
            ),
            sum(rows, 'qty'),
          );
        },
      },
    ],
  },
  revenue: {
    unit: '元',
    main: 'erp_shipments',
    needs: [{ table: 'erp_shipments', columns: ['amount'] }],
    formula: '出貨金額加總',
    parts: (t) => [{ label: '出貨金額', unit: '元', value: sum(t.erp_shipments, 'amount') }],
    value: first,
    sql: { select: 'SUM(t.amount)' },
    owner: '財務',
    since: '2025-01',
    rule: '未稅，以出貨日歸月。退貨與折讓沒有放進這個 Demo。',
    alternatives: [],
  },
  cost: {
    unit: '元',
    main: 'erp_shipments',
    needs: [
      { table: 'erp_shipments', columns: ['qty'] },
      { table: 'erp_standard_costs', columns: ['unit_cost'] },
    ],
    formula: '每張出貨單的數量 × 當月單位標準成本，再加總',
    parts: (t) => [{ label: '銷貨成本', unit: '元', value: costOfGoods(t) }],
    value: first,
    sql: { select: 'SUM(t.qty * c.unit_cost)', join: COST_JOIN },
    owner: '財務',
    since: '2026-01',
    rule: '用標準成本，不是實際成本；差異分攤沒有放進這個 Demo。',
    alternatives: [
      {
        name: '只算材料',
        usedBy: '採購報表',
        how: '出貨數量 × 材料成本，不含人工和製造費用',
        value: (t) => costOfGoods(t, (row) => row.material as number),
      },
    ],
  },
  margin: {
    unit: '%',
    main: 'erp_shipments',
    needs: [
      { table: 'erp_shipments', columns: ['qty', 'amount'] },
      { table: 'erp_standard_costs', columns: ['unit_cost'] },
    ],
    formula: '（出貨金額 − 銷貨成本）÷ 出貨金額',
    parts: (t) => [
      { label: '出貨金額', unit: '元', value: sum(t.erp_shipments, 'amount') },
      { label: '銷貨成本', unit: '元', value: costOfGoods(t) },
    ],
    value: ([amount, cost]) => ratio(amount.value - cost.value, amount.value),
    work: ([amount, cost]) => `（${amount} − ${cost}）÷ ${amount}`,
    sql: { select: '(SUM(t.amount) - SUM(t.qty * c.unit_cost)) / SUM(t.amount)', join: COST_JOIN },
    owner: '財務',
    since: '2026-01',
    rule: '成本用標準成本，含材料、人工、製造費用。',
    alternatives: [
      {
        name: '材料毛利率',
        usedBy: '業務報價單',
        how: '成本只扣材料，數字會高很多',
        value: (t) => {
          const amount = sum(t.erp_shipments, 'amount');
          return ratio(amount - costOfGoods(t, (row) => row.material as number), amount);
        },
      },
    ],
  },
  complaints: {
    unit: '件',
    main: 'qms_complaints',
    needs: [{ table: 'qms_complaints', columns: ['complaint_no'] }],
    formula: '客訴單的張數',
    parts: (t) => [{ label: '客訴單', unit: '件', value: (t.qms_complaints ?? []).length }],
    value: first,
    sql: { select: 'COUNT(*)' },
    owner: '品質管理',
    since: '2025-01',
    rule: '以受理日歸月，一張單算一次，不看數量。',
    alternatives: [{ name: '客訴數量', usedBy: '出貨檢討會', how: '客訴單上的產品數量加總', value: (t) => sum(t.qms_complaints, 'qty') }],
  },
};

export const METRICS = Object.fromEntries(METRIC_IDS.map((id) => [id, { id, name: METRIC_WORDS[id].name, ...DEFINITIONS[id] }])) as Record<
  MetricId,
  Metric
>;
