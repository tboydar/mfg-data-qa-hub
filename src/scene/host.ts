// 3D 場景的管家：決定要不要用 3D、需要時才下載 three.js、頁面重畫時把同一個畫布接回去、離開時釋放。

import { isPhone } from '../charts/scale.ts';
import type { FactoryView } from '../domain/factory-view.ts';
import type { Campus } from './campus.ts';

export type ViewMode = '3d' | 'plan';

let webgl: boolean | null = null;
/** 瀏覽器能不能畫 WebGL。只試一次，試完馬上把資源還回去。 */
export function hasWebgl(): boolean {
  if (webgl !== null) return webgl;
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    webgl = gl !== null;
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
  } catch {
    webgl = false;
  }
  return webgl;
}

export const prefersStill = (): boolean => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

/** 沒有特別選的時候：手機、減少動態、不支援 WebGL 都先給平面圖。 */
export const defaultMode = (): ViewMode => (hasWebgl() && !isPhone() && !prefersStill() ? '3d' : 'plan');

let campus: Campus | null = null;
let visit = 0;

export interface SceneState {
  view: FactoryView;
  picked: string | null;
}

export const isSceneReady = (): boolean => campus !== null;

/** 把場景放進 slot。還沒下載就先下載；下載中又重畫時，等一下會接到最新的 slot。 */
export async function showScene(
  slot: () => HTMLElement | null,
  state: () => SceneState,
  onPick: (id: string) => void,
  onFail: () => void,
): Promise<void> {
  if (!campus) {
    const ticket = visit;
    try {
      const { createCampus } = await import('./campus.ts');
      // 下載完已經離開這一頁，就不要建了
      if (ticket !== visit || !slot()) return;
      campus ??= createCampus({ onPick, onFail: () => fail(onFail), still: prefersStill() });
    } catch (error) {
      console.warn('3D 場景開不起來，改用平面圖', error);
      if (ticket === visit) fail(onFail);
      return;
    }
  }
  const place = slot();
  if (!place) return;
  if (campus.root.parentElement !== place) place.replaceChildren(campus.root);
  const { view, picked } = state();
  campus.update(view, picked);
}

function fail(onFail: () => void): void {
  leaveScene();
  webgl = false;
  onFail();
}

export const turnScene = (step: number): void => campus?.turn(step);

/** 離開頁面或換成平面圖：畫布、幾何、材質、事件全部釋放。 */
export function leaveScene(): void {
  visit += 1;
  campus?.dispose();
  campus = null;
}
