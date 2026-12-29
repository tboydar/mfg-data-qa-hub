// 線條圖示。只當文字的輔助，所以一律對讀屏軟體隱藏。

import { html, Safe } from './dom.ts';

const PATHS = {
  factory: 'M3 20V10l5 3V10l5 3V5h4l1 15zM3 20h18M8 17h1M12 17h1M16 17h1',
  ask: 'M4 5h16v11H9l-5 4zM8 9h8M8 12h5',
  report: 'M5 3h14v18H5zM5 8h14M10 8v13M5 13h14M5 17h14',
  ruler: 'M3 16 16 3l5 5L8 21zM7 12l2 2M10 9l3 3M13 6l2 2',
  database: 'M4 6c0-4 16-4 16 0s-16 4-16 0zM4 6v12c0 4 16 4 16 0V6M4 12c0 4 16 4 16 0',
  key: 'M14 10a4.5 4.5 0 1 0-4 4l2 0 0 2 2 0 0 2 3 0 3-3zM7.5 8.5h.01',
  list: 'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01',
  info: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 11v5M12 8h.01',
  lock: 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3',
  hide: 'M4 12s3-6 8-6 8 6 8 6-3 6-8 6-8-6-8-6zM5 19 19 5M12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z',
  play: 'M8 5l11 7-11 7z',
  stop: 'M7 6h10v12H7z',
  left: 'M9 5 4 10l5 5M4 10h10a5 5 0 0 1 0 10h-3',
  right: 'M15 5l5 5-5 5M20 10H10a5 5 0 0 0 0 10h3',
} as const;
export type IconId = keyof typeof PATHS;

export const icon = (id: IconId): Safe => html`<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="${PATHS[id]}"/></svg>`;

export type LampColor = 'red' | 'amber' | 'green' | 'off';

/** 三色燈：工廠機台上那一支。上紅、中黃、下綠，只亮一格。 */
export const lamp = (lit: LampColor): Safe =>
  new Safe(
    `<svg class="lamp" viewBox="0 0 14 34" aria-hidden="true">${(['red', 'amber', 'green'] as const)
      .map((color, i) => `<rect class="lamp-${color}${color === lit ? ' is-lit' : ''}" x="2" y="${1 + i * 9}" width="10" height="8" rx="1.5"/>`)
      .join('')}<path class="lamp-pole" d="M7 28v5M3 33.2h8"/></svg>`,
  );
