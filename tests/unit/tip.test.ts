import { afterEach, beforeEach, expect, test } from 'bun:test';
import { mountTips, tip } from '../../src/charts/tip.ts';

let box: HTMLElement;
let top = 0;

beforeEach(() => {
  top = 100;
  document.body.innerHTML = `<main><div data-plot tabindex="0"><i class="stop"></i><i class="stop"></i></div></main><div id="tip"></div>`;
  document.querySelectorAll<HTMLElement>('.stop').forEach((stop, at) => {
    stop.dataset.tip = tip(`${at + 10} 月`, [{ tone: 'p2', name: '二廠', value: '95.1%' }]);
    stop.getBoundingClientRect = () => new DOMRect(50, top, 8, 8);
  });
  box = document.querySelector<HTMLElement>('#tip')!;
  mountTips(document.querySelector('main')!, box);
});
afterEach(() => {
  document.body.innerHTML = '';
});

const press = (key: string): boolean =>
  document.querySelector('[data-plot]')!.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));

test('按左鍵從最後一點開始看', () => {
  press('ArrowLeft');
  expect(box.classList.contains('is-shown')).toBe(true);
  expect(box.textContent).toContain('11 月');
});

test('捲動時提示框跟著那一點走，不會自己消失', () => {
  press('ArrowLeft');
  const before = box.style.top;
  top = 160;
  window.dispatchEvent(new Event('scroll'));
  expect(box.classList.contains('is-shown')).toBe(true);
  expect(box.style.top).not.toBe(before);
});

test('那一點捲出畫面就收起來', () => {
  press('ArrowLeft');
  top = -40;
  window.dispatchEvent(new Event('scroll'));
  expect(box.classList.contains('is-shown')).toBe(false);
});
