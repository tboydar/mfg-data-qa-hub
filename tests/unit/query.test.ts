import { describe, expect, test } from 'bun:test';
import { checkQuery } from '../../src/shared/query.ts';

const good = { metrics: ['yield'], from: '2026-11', to: '2026-11', plants: ['P2'], groupBy: null };

describe('結構化查詢的檢查', () => {
  test('多出來的欄位一律丟掉，模型塞的數字進不來', () => {
    const checked = checkQuery({ ...good, value: 0.99, role: 'finance', sql: 'DROP TABLE' });
    expect(checked).toEqual({ ok: true, query: good as never });
  });
  test('重複和順序會整理好，三個廠都寫等於不限', () => {
    const checked = checkQuery({ ...good, metrics: ['margin', 'output', 'margin'], plants: ['P3', 'P1', 'P2'] });
    expect(checked).toMatchObject({ ok: true, query: { metrics: ['output', 'margin'], plants: [] } });
  });
  test.each([
    [null, 'shape'],
    ['yield', 'shape'],
    [{ ...good, metrics: ['salary'] }, 'shape'],
    [{ ...good, plants: ['P9'] }, 'shape'],
    [{ ...good, groupBy: 'employee' }, 'shape'],
    [{ ...good, from: '2026-13' }, 'shape'],
    [{ ...good, from: 202611 }, 'shape'],
    [{ ...good, metrics: [] }, 'no-metric'],
    [{ ...good, from: '2026-11', to: '2026-10' }, 'period'],
    [{ ...good, to: '2026-12' }, 'period'],
    [{ ...good, from: '2024-12' }, 'period'],
  ])('%j 不接受（%s）', (input, reason) => {
    expect(checkQuery(input)).toEqual({ ok: false, reason: reason as never });
  });
});
