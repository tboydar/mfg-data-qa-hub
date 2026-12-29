// 全站唯一的狀態：現在的身分、權限設定、目前這一題、查詢紀錄、權限異動。
// 存在瀏覽器的 localStorage，格式改了就加版本號，舊資料直接換成初始狀態。

import type { DataClass, TableId } from '../data/model.ts';
import { checkGrants, DEFAULT_GRANTS, DEFAULT_ROLE, type Grant, type Grants, ROLE_IDS, type RoleId } from '../domain/access.ts';
import { answer, type Status, tablesUsed } from '../domain/engine.ts';
import type { Fallback, Reading } from '../domain/reader.ts';
import { readByRules } from '../domain/reader-rules.ts';
import type { StructuredQuery } from '../shared/query.ts';
import type { MetricId } from '../shared/vocab.ts';

export interface LogEntry {
  id: string;
  at: string;
  role: RoleId;
  question: string;
  by: 'ai' | 'rules';
  fallback: Fallback | null;
  model: string | null;
  query: StructuredQuery | null;
  /** 每個指標給了沒有、為什麼。只記結果，不記數字，免得紀錄本身變成另一個外流的地方。 */
  decisions: { metric: MetricId; status: Status; reason: string | null; sql: string | null }[];
  reads: { table: TableId; rows: number }[];
}

export interface GrantChange {
  id: string;
  at: string;
  by: RoleId;
  role: RoleId;
  cls: DataClass;
  from: Grant;
  to: Grant;
}

export interface State {
  version: number;
  role: RoleId;
  useAi: boolean;
  grants: Grants;
  /** 從初始時間起過了幾分鐘。每個動作加一分鐘，所以示範時間不會跳回去，也不會洩漏真實時間。 */
  minutes: number;
  nextQuery: number;
  nextChange: number;
  current: { question: string; reading: Reading; logId: string; key: string } | null;
  log: LogEntry[];
  changes: GrantChange[];
}

const KEY = 'mfg-data-qa-hub';
const VERSION = 1;
const MAX_LOG = 200;
export const FIRST_QUESTION = '二廠上個月的產量、良率、出貨金額和毛利率';

/** 示範時間：從 2026-12-01 09:00 起算。 */
export function clock(minutes: number): string {
  return new Date(Date.UTC(2026, 11, 1, 9, minutes)).toISOString().slice(0, 16).replace('T', ' ');
}

/** 身分或權限變了，同一題的答案就要重算、重記。 */
export const answerKey = (state: State): string => `${state.role}:${state.nextChange}`;

/** 記一筆查詢，回傳紀錄編號。 */
function record(state: State, role: RoleId, question: string, reading: Reading): string {
  const result = reading.query && answer(state.grants, role, reading.query);
  const reads = new Map<TableId, number>();
  for (const item of result?.metrics ?? []) for (const { table, rows } of tablesUsed(item)) reads.set(table, rows);
  const id = `Q-${String(state.nextQuery).padStart(4, '0')}`;
  state.minutes += 1;
  state.nextQuery += 1;
  state.log.unshift({
    id,
    at: clock(state.minutes),
    role,
    question,
    by: reading.by,
    fallback: reading.fallback,
    model: reading.model,
    query: reading.query,
    decisions: (result?.metrics ?? []).map(({ metric, status, reason, sql }) => ({ metric, status, reason, sql })),
    reads: [...reads].map(([table, rows]) => ({ table, rows })),
  });
  state.log.length = Math.min(state.log.length, MAX_LOG);
  return id;
}

const rulesReading = (question: string, fallback: Fallback): Reading => ({ by: 'rules', fallback, model: null, ...readByRules(question) });

function initialState(): State {
  const state: State = {
    version: VERSION,
    role: DEFAULT_ROLE,
    useAi: true,
    grants: structuredClone(DEFAULT_GRANTS),
    minutes: 0,
    nextQuery: 1,
    nextChange: 1,
    current: null,
    log: [],
    changes: [],
  };
  // 先放幾筆其他身分的紀錄，查詢紀錄頁一開始就有東西可以看。內容也是用同一套引擎跑出來的。
  const history: [RoleId, string][] = [
    ['finance', '上一季各廠的毛利率'],
    ['sales', '上個月各客戶的出貨金額'],
    ['sales', '二廠上個月的成本'],
    ['plant', '一廠上個月的良率'],
    ['finance', '今年每個月的出貨金額'],
  ];
  for (const [role, question] of history) {
    record(state, role, question, rulesReading(question, 'preset'));
    state.minutes += 6;
  }
  setCurrent(state, FIRST_QUESTION, rulesReading(FIRST_QUESTION, 'preset'));
  return state;
}

function setCurrent(state: State, question: string, reading: Reading): void {
  const logId = record(state, state.role, question, reading);
  state.current = { question, reading, logId, key: answerKey(state) };
}

function load(): State {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null') as State | null;
    if (
      saved?.version === VERSION &&
      ROLE_IDS.includes(saved.role) &&
      checkGrants(saved.grants) &&
      Array.isArray(saved.log) &&
      Array.isArray(saved.changes)
    )
      return saved;
  } catch {
    // 讀不到（無痕模式、內嵌頁面）或內容壞掉：用初始狀態，功能照常，只是重新整理後不會留下紀錄
  }
  return initialState();
}

let state = load();
const listeners = new Set<() => void>();

function commit(): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    // 存不進去就只留在記憶體
  }
  for (const listener of listeners) listener();
}

export const store = {
  get state(): Readonly<State> {
    return state;
  },

  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },

  /** 換身分。目前這一題會用新的身分重查一次，並記在新身分名下。 */
  setRole(role: RoleId): void {
    if (role === state.role) return;
    state.role = role;
    this.refreshCurrent(false);
    commit();
  },

  setUseAi(useAi: boolean): void {
    state.useAi = useAi;
    commit();
  },

  ask(question: string, reading: Reading): void {
    setCurrent(state, question, reading);
    commit();
  },

  /** 身分或權限在上次作答之後變過，就重查一次。讀題結果沿用，不會再問一次 AI。 */
  refreshCurrent(notify = true): void {
    if (!state.current || state.current.key === answerKey(state)) return;
    setCurrent(state, state.current.question, state.current.reading);
    if (notify) commit();
  },

  /** 改一格權限。只有資料管理員可以改，而且不能改自己那一欄，免得自己幫自己開權限。 */
  setGrant(role: RoleId, cls: DataClass, to: Grant): boolean {
    const from = state.grants[role][cls];
    if (state.role !== 'steward' || role === 'steward' || from === to) return false;
    state.minutes += 1;
    state.changes.unshift({ id: `P-${String(state.nextChange).padStart(4, '0')}`, at: clock(state.minutes), by: state.role, role, cls, from, to });
    state.nextChange += 1;
    state.grants[role][cls] = to;
    commit();
    return true;
  },

  reset(): void {
    state = initialState();
    commit();
  },
};
