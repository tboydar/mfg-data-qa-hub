// 資料模型：有哪些系統、資料表、欄位，每個欄位屬於哪一種資料類別。
// 權限是對「資料類別」給的，所以新增欄位時只要標好類別，既有的權限就會自動套用。

import type { PlantId } from '../shared/vocab.ts';

export const DATA_CLASSES = {
  production: { name: '生產數據', what: '投入、良品、重工、報廢數量與機台時間' },
  delivery: { name: '出貨與交期', what: '出貨數量與客戶要求日' },
  price: { name: '售價與金額', what: '單價與出貨金額' },
  cost: { name: '成本', what: '材料、人工、製造費用與單位標準成本' },
  quality: { name: '客訴', what: '客訴單號、類別與數量' },
  customer: { name: '客戶名稱', what: '這筆交易是哪個客戶' },
} as const;
export type DataClass = keyof typeof DATA_CLASSES;
export const DATA_CLASS_IDS = Object.keys(DATA_CLASSES) as DataClass[];

export type TableId = 'mes_work_orders' | 'erp_shipments' | 'erp_standard_costs' | 'qms_complaints';
export type Cell = string | number;
export type Row = Record<string, Cell>;

export interface Column {
  id: string;
  name: string;
  /** null 代表識別用的欄位（單號、日期、廠別、產品），看得到這張表的人都看得到。 */
  cls: DataClass | null;
  numeric?: boolean;
}

export interface Table {
  id: TableId;
  name: string;
  system: string;
  /** 用哪一欄判斷期間。 */
  dateColumn: string;
  /**
   * 這張表怎麼配合「只能看某些地區」的限制：
   * column＝有地區欄位，照欄位篩；none＝沒有地區欄位，限地區的身分整張都不給；
   * reference＝主檔，沒有交易內容，不必按地區篩。
   */
  region: 'column' | 'none' | 'reference';
  grain: string;
  refresh: string;
  columns: readonly Column[];
}

export const TABLES: Record<TableId, Table> = {
  mes_work_orders: {
    id: 'mes_work_orders',
    name: '生產工單',
    system: 'MES 製造執行系統',
    dateColumn: 'closed_on',
    region: 'none',
    grain: '一張結案工單一列',
    refresh: '每小時',
    columns: [
      { id: 'wo_no', name: '工單號', cls: null },
      { id: 'closed_on', name: '結案日', cls: null },
      { id: 'plant', name: '廠別', cls: null },
      { id: 'line', name: '產線', cls: null },
      { id: 'product', name: '產品', cls: null },
      { id: 'input_qty', name: '投入數', cls: 'production', numeric: true },
      { id: 'good_qty', name: '良品數', cls: 'production', numeric: true },
      { id: 'rework_qty', name: '重工數', cls: 'production', numeric: true },
      { id: 'scrap_qty', name: '報廢數', cls: 'production', numeric: true },
      { id: 'planned_min', name: '計畫分鐘', cls: 'production', numeric: true },
      { id: 'run_min', name: '運轉分鐘', cls: 'production', numeric: true },
    ],
  },
  erp_shipments: {
    id: 'erp_shipments',
    name: '出貨明細',
    system: 'ERP 企業資源規劃',
    dateColumn: 'shipped_on',
    region: 'column',
    grain: '一張出貨單一列',
    refresh: '每天 06:00',
    columns: [
      { id: 'ship_no', name: '出貨單號', cls: null },
      { id: 'shipped_on', name: '出貨日', cls: null },
      { id: 'plant', name: '廠別', cls: null },
      { id: 'product', name: '產品', cls: null },
      { id: 'region', name: '地區', cls: null },
      { id: 'customer', name: '客戶', cls: 'customer' },
      { id: 'due_on', name: '客戶要求日', cls: 'delivery' },
      { id: 'qty', name: '數量', cls: 'delivery', numeric: true },
      { id: 'unit_price', name: '單價', cls: 'price', numeric: true },
      { id: 'amount', name: '金額', cls: 'price', numeric: true },
    ],
  },
  erp_standard_costs: {
    id: 'erp_standard_costs',
    name: '標準成本表',
    system: 'ERP 企業資源規劃',
    dateColumn: 'month',
    region: 'reference',
    grain: '每個月、每個產品一列',
    refresh: '每月 3 日',
    columns: [
      { id: 'month', name: '月份', cls: null },
      { id: 'plant', name: '廠別', cls: null },
      { id: 'product', name: '產品', cls: null },
      { id: 'material', name: '材料', cls: 'cost', numeric: true },
      { id: 'labor', name: '人工', cls: 'cost', numeric: true },
      { id: 'overhead', name: '製造費用', cls: 'cost', numeric: true },
      { id: 'unit_cost', name: '單位成本', cls: 'cost', numeric: true },
    ],
  },
  qms_complaints: {
    id: 'qms_complaints',
    name: '客訴單',
    system: 'QMS 品質管理系統',
    dateColumn: 'received_on',
    region: 'column',
    grain: '一件客訴一列',
    refresh: '每天 06:00',
    columns: [
      { id: 'complaint_no', name: '客訴單號', cls: 'quality' },
      { id: 'received_on', name: '受理日', cls: null },
      { id: 'plant', name: '廠別', cls: null },
      { id: 'product', name: '產品', cls: null },
      { id: 'region', name: '地區', cls: null },
      { id: 'customer', name: '客戶', cls: 'customer' },
      { id: 'category', name: '類別', cls: 'quality' },
      { id: 'qty', name: '數量', cls: 'quality', numeric: true },
    ],
  },
};
export const TABLE_IDS = Object.keys(TABLES) as TableId[];

export const REGIONS = ['歐洲', '北美', '亞洲'] as const;
export type Region = (typeof REGIONS)[number];

export interface Product {
  name: string;
  plant: PlantId;
  line: string;
  price: number;
  costRatio: number;
  yield: number;
  lot: number;
}

/** 產品只用一般名詞，不編料號，免得剛好和真的料號一樣。 */
export const PRODUCTS: readonly Product[] = [
  { name: '金屬外殼', plant: 'P1', line: 'A 線', price: 180, costRatio: 0.74, yield: 0.978, lot: 2400 },
  { name: '固定支架', plant: 'P1', line: 'B 線', price: 65, costRatio: 0.78, yield: 0.985, lot: 4000 },
  { name: '小型馬達', plant: 'P2', line: 'A 線', price: 420, costRatio: 0.71, yield: 0.966, lot: 1200 },
  { name: '幫浦模組', plant: 'P2', line: 'B 線', price: 1250, costRatio: 0.69, yield: 0.957, lot: 500 },
  { name: '控制板', plant: 'P3', line: 'A 線', price: 560, costRatio: 0.66, yield: 0.971, lot: 1500 },
  { name: '感測模組', plant: 'P3', line: 'B 線', price: 780, costRatio: 0.62, yield: 0.962, lot: 1000 },
];

/** 客戶只用地區加代號，不編公司名。 */
export const CUSTOMERS: readonly { name: string; region: Region; weight: number }[] = [
  { name: '歐洲客戶 E1', region: '歐洲', weight: 0.17 },
  { name: '歐洲客戶 E2', region: '歐洲', weight: 0.1 },
  { name: '歐洲客戶 E3', region: '歐洲', weight: 0.07 },
  { name: '北美客戶 N1', region: '北美', weight: 0.2 },
  { name: '北美客戶 N2', region: '北美', weight: 0.11 },
  { name: '北美客戶 N3', region: '北美', weight: 0.06 },
  { name: '亞洲客戶 A1', region: '亞洲', weight: 0.14 },
  { name: '亞洲客戶 A2', region: '亞洲', weight: 0.09 },
  { name: '亞洲客戶 A3', region: '亞洲', weight: 0.06 },
];

/** 有小數的欄位：單位成本以元計，保留兩位。 */
export const DECIMAL_COLUMNS: ReadonlySet<string> = new Set(['material', 'labor', 'overhead', 'unit_cost']);
