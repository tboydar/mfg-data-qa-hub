// 畫面工具：會自動跳脫的 HTML 樣板、事件委派、重畫後保留焦點、提示訊息。
// 沒有用前端框架：每一頁就是「狀態 → HTML 字串」，狀態變了就重畫。

/** 已經處理過、可以直接放進 innerHTML 的 HTML。 */
export class Safe {
  constructor(readonly text: string) {}
}

const ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const escapeHtml = (value: unknown): string => String(value).replace(/[&<>"']/g, (c) => ESCAPES[c]);

function render(value: unknown): string {
  if (value === null || value === undefined || typeof value === 'boolean') return '';
  if (value instanceof Safe) return value.text;
  if (Array.isArray(value)) return value.map(render).join('');
  return escapeHtml(value);
}

/** 樣板標籤：放進 ${} 的值一律跳脫，只有另一段 html`` 會原樣插入。使用者打的問題因此不會變成程式碼。 */
export function html(strings: TemplateStringsArray, ...values: unknown[]): Safe {
  return new Safe(strings.reduce((out, part, i) => out + part + (i < values.length ? render(values[i]) : ''), ''));
}

/** 重畫一塊畫面。鍵盤焦點原本在裡面的話，重畫後放回同一個 id 的控制項。 */
export function setHtml(el: Element, content: Safe): void {
  const id = el.contains(document.activeElement) ? document.activeElement?.id : null;
  el.innerHTML = content.text;
  if (id) document.getElementById(id)?.focus({ preventScroll: true });
}

export function $<T extends Element = HTMLElement>(selector: string, root: ParentNode = document): T {
  const el = root.querySelector<T>(selector);
  if (!el) throw new Error(`找不到元素：${selector}`);
  return el;
}

/** 事件委派：在 root 聽一次，之後重畫出來的元素也有效。回傳取消函式。 */
export function on(root: HTMLElement, type: string, selector: string, handler: (target: HTMLElement, event: Event) => void): () => void {
  const listener = (event: Event) => {
    const target = (event.target as Element | null)?.closest<HTMLElement>(selector);
    if (target && root.contains(target)) handler(target, event);
  };
  root.addEventListener(type, listener);
  return () => root.removeEventListener(type, listener);
}

let timer = 0;
export function toast(message: string): void {
  const box = $('#toast');
  box.textContent = message;
  box.classList.add('is-shown');
  clearTimeout(timer);
  timer = window.setTimeout(() => box.classList.remove('is-shown'), 3500);
}
