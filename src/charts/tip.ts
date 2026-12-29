// 圖的提示框。滑鼠移過去、手指點一下、或用鍵盤左右鍵都看得到同一段內容。
// 內容一律用 textContent 放進去，資料裡就算有標籤也不會變成 HTML。

import { on } from '../ui/dom.ts';
import type { Tone } from './line.ts';

export interface TipRow {
  tone: Tone;
  name: string;
  value: string;
}

/** 存進 data-tip 的格式：第一行是標題，之後一行一筆，用 tab 分開。 */
export const tip = (title: string, rows: TipRow[]): string => [title, ...rows.map((r) => [r.tone, r.name, r.value].join('\t'))].join('\n');

const make = (tag: string, className: string, text = ''): HTMLElement => {
  const el = document.createElement(tag);
  el.className = className;
  el.textContent = text;
  return el;
};

function fill(box: HTMLElement, text: string): void {
  const [title, ...rows] = text.split('\n');
  box.replaceChildren(
    make('strong', '', title),
    ...(rows.length ? rows : ['\t沒有資料\t']).map((row) => {
      const [tone, name, value] = row.split('\t');
      const line = make('span', 'tip-row');
      line.append(make('i', `key tone-${tone}`), make('span', 'tip-name', name), make('b', '', value));
      return line;
    }),
  );
}

export function mountTips(root: HTMLElement, box: HTMLElement): { hide: () => void } {
  let current: Element | null = null;

  const hide = (): void => {
    current?.classList.remove('is-on');
    current = null;
    box.classList.remove('is-shown');
  };
  const markOf = (stop: Element): DOMRect => (stop.querySelector('.dot, .point, .bar, .cross') ?? stop).getBoundingClientRect();
  const show = (stop: Element): void => {
    if (stop !== current) {
      current?.classList.remove('is-on');
      current = stop;
      stop.classList.add('is-on');
      fill(box, (stop as SVGElement).dataset.tip ?? '');
    }
    box.classList.add('is-shown');
    const mark = markOf(stop);
    const size = box.getBoundingClientRect();
    const room = document.documentElement.clientWidth;
    // 預設放在右邊，放不下就換到左邊，不蓋住正在看的那一點
    const beside = mark.right + 14 + size.width > room - 8 ? mark.left - 14 - size.width : mark.right + 14;
    box.style.left = `${Math.max(8, beside)}px`;
    box.style.top = `${Math.max(8, mark.top + mark.height / 2 - size.height / 2)}px`;
  };

  on(root, 'pointerover', '.stop', show);
  on(root, 'pointerdown', '.stop', show);
  root.addEventListener('pointerover', (event) => {
    if (current && !(event.target as Element).closest('.stop')) hide();
  });
  root.addEventListener('pointerleave', hide);
  // 用 Tab 走到圖上時瀏覽器會自己捲動，所以捲動時跟著那一點走，捲出畫面才收起來
  window.addEventListener(
    'scroll',
    () => {
      if (!current) return;
      const { top, bottom } = markOf(current);
      if (bottom < 0 || top > window.innerHeight) hide();
      else show(current);
    },
    { passive: true },
  );

  on(root, 'keydown', '[data-plot]', (plot, event) => {
    const { key } = event as KeyboardEvent;
    if (key === 'Escape') return hide();
    const stops = [...plot.querySelectorAll('.stop')];
    const at = current ? stops.indexOf(current) : -1;
    const next = {
      ArrowRight: at + 1,
      ArrowDown: at + 1,
      ArrowLeft: at < 0 ? stops.length - 1 : at - 1,
      ArrowUp: at < 0 ? stops.length - 1 : at - 1,
      Home: 0,
      End: stops.length - 1,
    }[key];
    if (next === undefined) return;
    event.preventDefault();
    show(stops[Math.min(Math.max(next, 0), stops.length - 1)]);
  });
  on(root, 'focusout', '[data-plot]', hide);
  return { hide };
}
