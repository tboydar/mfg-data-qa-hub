// 前端和 Worker 共用的詞彙表：有哪些指標、廠別、拆法，以及各自的說法。
// 讀題（規則或模型）只能從這裡挑代號，挑不出來就是讀不懂，不會自己生一個指標。

/** 資料涵蓋的月份。Demo 的「今天」固定在 2026-12-01，所以最後一個完整月是 2026-11。 */
export const FIRST_MONTH = '2025-01';
export const LAST_MONTH = '2026-11';
export const TODAY = '2026-12-01';

export const METRIC_IDS = ['output', 'yield', 'utilization', 'shipQty', 'otd', 'revenue', 'cost', 'margin', 'complaints'] as const;
export type MetricId = (typeof METRIC_IDS)[number];

export const PLANT_IDS = ['P1', 'P2', 'P3'] as const;
export type PlantId = (typeof PLANT_IDS)[number];

export const GROUP_IDS = ['plant', 'month', 'product', 'region', 'customer'] as const;
export type GroupId = (typeof GROUP_IDS)[number];

/** 指標名稱與常見說法。長的詞先比對，所以「出貨金額」不會被「出貨」搶走。 */
export const METRIC_WORDS: Record<MetricId, { name: string; words: readonly string[] }> = {
  output: { name: '產量', words: ['產量', '生產量', '生產數量', '產出', '做了多少'] },
  yield: { name: '良率', words: ['良率', '不良率', '良品率', '不良'] },
  utilization: { name: '稼動率', words: ['稼動率', '稼動', '設備利用率', '機台利用率'] },
  shipQty: { name: '出貨數量', words: ['出貨數量', '出貨量', '出貨件數', '出了多少貨', '出貨'] },
  otd: { name: '準交率', words: ['準交率', '準時交貨率', '準時交貨', '達交率', '達交', '準交', '交期'] },
  revenue: { name: '出貨金額', words: ['出貨金額', '營收', '營業額', '銷售額', '銷售金額', '業績'] },
  cost: { name: '銷貨成本', words: ['銷貨成本', '標準成本', '成本'] },
  margin: { name: '毛利率', words: ['毛利率', '毛利', '利潤率', '利潤'] },
  complaints: { name: '客訴件數', words: ['客訴件數', '客訴', '客戶抱怨', '抱怨'] },
};

export const PLANT_WORDS: Record<PlantId, { name: string; line: string; words: readonly string[] }> = {
  P1: { name: '一廠', line: '沖壓', words: ['一廠', '第一廠', '1廠', '沖壓廠'] },
  P2: { name: '二廠', line: '組裝', words: ['二廠', '第二廠', '2廠', '組裝廠'] },
  P3: { name: '三廠', line: '電子', words: ['三廠', '第三廠', '3廠', '電子廠'] },
};

export const GROUP_WORDS: Record<GroupId, { name: string; words: readonly string[] }> = {
  plant: { name: '廠別', words: ['各廠', '每個廠', '每一廠', '哪個廠', '哪一廠', '按廠', '分廠', '三個廠'] },
  month: { name: '月份', words: ['每個月', '每月', '各月', '逐月', '按月', '哪個月', '趨勢'] },
  product: { name: '產品', words: ['各產品', '每個產品', '哪個產品', '按產品', '分產品'] },
  region: { name: '地區', words: ['各地區', '各區', '每個地區', '哪個地區', '按地區'] },
  customer: { name: '客戶', words: ['各客戶', '每個客戶', '哪個客戶', '按客戶', '分客戶'] },
};

/** 只問「表現如何」時要看的一組指標。 */
export const OVERVIEW_METRICS: readonly MetricId[] = ['output', 'yield', 'otd', 'revenue', 'margin'];
export const OVERVIEW_WORDS = ['表現', '狀況', '概況', '怎麼樣', '如何'] as const;

export const MAX_QUESTION_LENGTH = 200;
