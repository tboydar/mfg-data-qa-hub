// 平面圖：和 3D 同一份資料的另一種畫法。手機、減少動態、不支援 WebGL 時用這個，也可以自己切過來。

import type { FactoryView } from '../domain/factory-view.ts';
import { allLines } from '../domain/factory-view.ts';
import { PLANT_WORDS } from '../shared/vocab.ts';
import { html, type Safe } from '../ui/dom.ts';
import { icon, lamp } from '../ui/icons.ts';
import { LIGHT_WORDS, lightMark, sizeText } from '../ui/words.ts';

export function plan(view: FactoryView, picked: string | null): Safe {
  const peak = Math.max(1, ...allLines(view).map((l) => l.size ?? 0));
  return html`<div class="plan">${view.plants.map((plant) => {
    const { name, line: craft } = PLANT_WORDS[plant.id];
    if (!plant.visible)
      return html`<section class="plan-plant is-locked"><h3>${name}<small>${craft}</small></h3><p class="locked">${icon('lock')}不在你的權限內</p></section>`;
    return html`<section class="plan-plant"><h3>${name}<small>${craft}</small></h3>
      ${plant.lines.map(
        (
          line,
        ) => html`<button type="button" class="plan-line" id="plan-${line.id}" data-line="${line.id}" aria-pressed="${String(line.id === picked)}">
          ${lamp(LIGHT_WORDS[line.light].lamp)}
          <span class="plan-name">${line.line} ${line.product}</span>
          <span class="plan-light">${lightMark(line.light)}</span>
          <svg class="plan-bar light-${line.light}" aria-hidden="true"><rect width="100%" height="100%" class="track"/>${
            line.size === null ? '' : html`<rect width="${((line.size / peak) * 100).toFixed(1)}%" height="100%" rx="2" class="fill"/>`
          }</svg>
          <span class="plan-size">${sizeText(view, line)}</span>
        </button>`,
      )}</section>`;
  })}</div>`;
}
