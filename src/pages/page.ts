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
}
