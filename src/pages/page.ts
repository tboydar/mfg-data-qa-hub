import type { Route } from '../core/router.ts';
import type { Safe } from '../ui/dom.ts';

export interface Page {
  path: string;
  title: string;
  render: (route: Route) => Safe;
  /** 在最外層掛一次事件。頁面重畫後仍然有效。 */
  bind?: (root: HTMLElement, redraw: () => void) => void;
  /** 進到這一頁時做的事，例如從網址帶進來的問題。 */
  enter?: (route: Route, redraw: () => void) => void;
  /** 每次重畫之後做的事，例如把 3D 畫布接回新的位置。 */
  after?: (redraw: () => void) => void;
  /** 離開這一頁時收拾：停掉計時、釋放 3D 佔用的記憶體。 */
  leave?: () => void;
}
