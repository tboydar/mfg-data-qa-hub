// 虛構工廠的四張資料表。全站的數字只有這一個來源，沒有任何頁面另外寫死數字。
//
// 三張表互相對得起來：出貨來自同一個月的良品，成本表每個月每個產品都有一列。
// 刻意放了一段情節：二廠的幫浦模組從 2026 年 10 月起良率下滑、交期變差，客訴跟著增加；
// 材料成本從 2026 年 8 月起上漲。這樣問「上個月」時，不同身分看到的重點才會不一樣。

import { monthsBetween } from '../domain/period.ts';
import { FIRST_MONTH, LAST_MONTH } from '../shared/vocab.ts';
import { CUSTOMERS, PRODUCTS, type Row, type TableId } from './model.ts';
import { between, forkRng, intBetween } from './random.ts';

export const SEED = 20261201;

const DAY = 86_400_000;
const addDays = (date: string, days: number): string => new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY).toISOString().slice(0, 10);
const dayOf = (month: string, day: number): string => `${month}-${String(day).padStart(2, '0')}`;
const compact = (month: string): string => month.slice(2).replace('-', '');
const pad = (n: number, width = 3): string => String(n).padStart(width, '0');

function build(): Record<TableId, Row[]> {
  const wo = forkRng(SEED, 'work-orders');
  const ship = forkRng(SEED, 'shipments');
  const costs = forkRng(SEED, 'costs');
  const claims = forkRng(SEED, 'complaints');

  const tables: Record<TableId, Row[]> = { mes_work_orders: [], erp_shipments: [], erp_standard_costs: [], qms_complaints: [] };
  const months = monthsBetween(FIRST_MONTH, LAST_MONTH);

  months.forEach((month, index) => {
    let woNo = 0;
    let shipNo = 0;
    let claimNo = 0;
    // 逐月小幅成長，二月（年節）產量較低
    const volume = (1 + index * 0.006) * (month.endsWith('-02') ? 0.72 : 1);

    for (const product of PRODUCTS) {
      const trouble = product.name === '幫浦模組' && month >= '2026-10';

      // 生產工單
      let good = 0;
      for (let i = 0; i < 8; i++) {
        const input = Math.round(product.lot * volume * between(wo, 0.8, 1.2));
        const rate = Math.min(0.998, product.yield + between(wo, -0.012, 0.012) - (trouble ? 0.034 : 0));
        const goodQty = Math.round(input * rate);
        const planned = Math.round(between(wo, 420, 960) / 10) * 10;
        good += goodQty;
        woNo += 1;
        tables.mes_work_orders.push({
          wo_no: `WO-${compact(month)}-${pad(woNo)}`,
          closed_on: dayOf(month, intBetween(wo, 1, 28)),
          plant: product.plant,
          line: product.line,
          product: product.name,
          input_qty: input,
          good_qty: goodQty,
          rework_qty: Math.round(goodQty * between(wo, 0.008, 0.026) * (trouble ? 2 : 1)),
          scrap_qty: input - goodQty,
          planned_min: planned,
          run_min: Math.round(planned * (between(wo, 0.78, 0.92) - (trouble ? 0.07 : 0))),
        });
      }

      // 標準成本：材料、人工、製造費用三項加總
      const base = product.price * product.costRatio;
      const materialRise = month >= '2026-08' ? 1 + 0.018 * (Number(month.slice(5)) - 7) : 1;
      const material = Math.round(base * 0.62 * materialRise * between(costs, 0.99, 1.01) * 100) / 100;
      const labor = Math.round(base * 0.2 * between(costs, 0.99, 1.01) * 100) / 100;
      const overhead = Math.round(base * 0.18 * between(costs, 0.99, 1.01) * 100) / 100;
      tables.erp_standard_costs.push({
        month,
        plant: product.plant,
        product: product.name,
        material,
        labor,
        overhead,
        unit_cost: Math.round((material + labor + overhead) * 100) / 100,
      });

      // 出貨：當月良品的九成多，依客戶占比分配，所以出貨不會多過做出來的數量
      for (const customer of CUSTOMERS) {
        const qty = Math.floor(good * 0.95 * customer.weight * between(ship, 0.86, 1.0));
        const price = Math.round(product.price * between(ship, 0.97, 1.05));
        const shippedOn = dayOf(month, intBetween(ship, 3, 28));
        const onTime = ship() < (trouble ? 0.72 : 0.94);
        shipNo += 1;
        tables.erp_shipments.push({
          ship_no: `SH-${compact(month)}-${pad(shipNo)}`,
          shipped_on: shippedOn,
          plant: product.plant,
          product: product.name,
          region: customer.region,
          customer: customer.name,
          due_on: addDays(shippedOn, onTime ? intBetween(ship, 0, 4) : -intBetween(ship, 1, 6)),
          qty,
          unit_price: price,
          amount: qty * price,
        });

        // 客訴：平常很少，出問題的產品明顯變多
        if (claims() < (trouble ? 0.34 : 0.085)) {
          claimNo += 1;
          tables.qms_complaints.push({
            complaint_no: `QC-${compact(month)}-${pad(claimNo, 2)}`,
            received_on: dayOf(month, intBetween(claims, 1, 28)),
            plant: product.plant,
            product: product.name,
            region: customer.region,
            customer: customer.name,
            category: trouble ? '功能' : ['外觀', '尺寸', '功能', '包裝'][intBetween(claims, 0, 3)],
            qty: intBetween(claims, 1, 40),
          });
        }
      }
    }
  });

  for (const id of ['mes_work_orders', 'erp_shipments', 'qms_complaints'] as const) {
    const [dateColumn, noColumn] = {
      mes_work_orders: ['closed_on', 'wo_no'],
      erp_shipments: ['shipped_on', 'ship_no'],
      qms_complaints: ['received_on', 'complaint_no'],
    }[id];
    tables[id].sort((a, b) => String(a[dateColumn]).localeCompare(String(b[dateColumn])) || String(a[noColumn]).localeCompare(String(b[noColumn])));
  }
  return tables;
}

let cache: Record<TableId, Row[]> | null = null;

/**
 * 沒有套用權限的完整資料。只有 src/domain/access.ts 和測試可以讀；
 * tests/unit/access.test.ts 會檢查其他檔案有沒有直接引用。
 */
export function rawTables(): Record<TableId, Row[]> {
  cache ??= build();
  return cache;
}
