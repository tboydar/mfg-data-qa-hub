// 權限。先決定一個身分在每張表「看得到哪幾列、哪幾欄」，後面的指標計算只拿得到篩過的資料。
// 所以不能看成本的身分，連成本欄位都不會出現在計算和畫面用的資料裡，不是算完再把答案藏起來。

import { rawTables } from '../data/factory.ts';
import { type Column, DATA_CLASS_IDS, type DataClass, type Region, type Row, TABLES, type TableId } from '../data/model.ts';
import { PLANT_WORDS, type PlantId } from '../shared/vocab.ts';

export type Grant = 'read' | 'mask' | 'deny';
export const GRANT_NAMES: Record<Grant, string> = { read: '可看', mask: '遮蔽', deny: '不可看' };

export const ROLE_IDS = ['plant', 'finance', 'sales', 'steward'] as const;
export type RoleId = (typeof ROLE_IDS)[number];

export interface Role {
  id: RoleId;
  name: string;
  /** 列範圍：沒寫就是不限。 */
  plants?: readonly PlantId[];
  regions?: readonly Region[];
  scopeText: string;
  duty: string;
}

export const ROLES: Record<RoleId, Role> = {
  plant: { id: 'plant', name: '二廠廠長', plants: ['P2'], scopeText: '只看二廠', duty: '顧產量、良率、交期' },
  finance: { id: 'finance', name: '財務', scopeText: '三個廠、所有地區', duty: '顧金額、成本、毛利' },
  sales: { id: 'sales', name: '歐洲區業務', regions: ['歐洲'], scopeText: '只看歐洲客戶', duty: '顧自己客戶的出貨與客訴' },
  steward: { id: 'steward', name: '資料管理員', scopeText: '三個廠、所有地區', duty: '管權限和指標口徑，不看營運數字' },
};
export const DEFAULT_ROLE: RoleId = 'plant';

export type Grants = Record<RoleId, Record<DataClass, Grant>>;

export const DEFAULT_GRANTS: Grants = {
  plant: { production: 'read', delivery: 'read', price: 'deny', cost: 'deny', quality: 'read', customer: 'mask' },
  finance: { production: 'read', delivery: 'read', price: 'read', cost: 'read', quality: 'read', customer: 'read' },
  sales: { production: 'deny', delivery: 'read', price: 'read', cost: 'deny', quality: 'read', customer: 'read' },
  steward: { production: 'mask', delivery: 'mask', price: 'mask', cost: 'mask', quality: 'mask', customer: 'mask' },
};

export const MASK = '＊＊＊';

export interface Slice {
  table: TableId;
  rows: Row[];
  /** 每個欄位對這個身分的狀態。deny 的欄位在 rows 裡根本不存在，mask 的欄位值一律是 ＊＊＊。 */
  columns: { column: Column; grant: Grant }[];
  /** 整張表都不能給的原因（例如沒有地區欄位，沒辦法只給歐洲）。 */
  blocked: string | null;
}

export interface Filter {
  from: string;
  to: string;
  plants: readonly PlantId[];
}

export const grantOf = (grants: Grants, role: RoleId, column: Column): Grant => (column.cls === null ? 'read' : grants[role][column.cls]);

/** 身分的廠別範圍和問題問的廠別取交集。null 代表不限；空陣列代表完全不在範圍內。 */
export function allowedPlants(role: RoleId, asked: readonly PlantId[]): PlantId[] | null {
  const own = ROLES[role].plants;
  if (!own) return asked.length ? [...asked] : null;
  return asked.length ? own.filter((p) => asked.includes(p)) : [...own];
}

/** 讀一張表。這是全站唯一會碰到完整資料的地方。 */
export function readTable(grants: Grants, roleId: RoleId, tableId: TableId, filter: Filter): Slice {
  const role = ROLES[roleId];
  const table = TABLES[tableId];
  const columns = table.columns.map((column) => ({ column, grant: grantOf(grants, roleId, column) }));
  if (role.regions && table.region === 'none') {
    return { table: tableId, rows: [], columns, blocked: `${table.name}沒有地區欄位，沒辦法只給${role.regions.join('、')}的部分，所以整張不提供` };
  }

  const plants = allowedPlants(roleId, filter.plants);
  const rows = rawTables()[tableId].filter((row) => {
    const month = String(row[table.dateColumn]).slice(0, 7);
    if (month < filter.from || month > filter.to) return false;
    if (plants && !plants.includes(row.plant as PlantId)) return false;
    return !role.regions || table.region !== 'column' || role.regions.includes(row.region as Region);
  });

  return {
    table: tableId,
    columns,
    blocked: null,
    rows: rows.map((row) =>
      Object.fromEntries(columns.filter((c) => c.grant !== 'deny').map((c) => [c.column.id, c.grant === 'mask' ? MASK : row[c.column.id]])),
    ),
  };
}

/** 檢查存在瀏覽器裡的權限設定。格式不對就整份換回預設，不會因為缺一格就變成可看。 */
export function checkGrants(input: unknown): Grants | null {
  if (typeof input !== 'object' || input === null) return null;
  for (const role of ROLE_IDS) {
    const row = (input as Record<string, unknown>)[role];
    if (typeof row !== 'object' || row === null) return null;
    for (const cls of DATA_CLASS_IDS) if (!Object.hasOwn(GRANT_NAMES, String((row as Record<string, unknown>)[cls]))) return null;
  }
  return input as Grants;
}

export function scopeLabel(roleId: RoleId, asked: readonly PlantId[]): string {
  const plants = allowedPlants(roleId, asked);
  const where = plants === null ? '三個廠' : plants.map((p) => PLANT_WORDS[p].name).join('、') || '（沒有可看的廠）';
  const regions = ROLES[roleId].regions;
  return regions ? `${where}，限${regions.join('、')}客戶` : where;
}
