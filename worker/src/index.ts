// Cloudflare 的進入點：把綁定接到 handle.ts，規則都在那裡。

import { DurableObject } from 'cloudflare:workers';
import { type Env, handle } from './handle.ts';

interface Bindings extends Omit<Env, 'takeOne'> {
  DAILY_COUNT: DurableObjectNamespace<DailyCount>;
}

/**
 * 全站共用的每日計數。每分鐘的上限是各據點分開算的概略值，擋不住總量；
 * 這個物件全球只有一份，所以一天最多問幾題是準的，費用也就有上限。
 */
export class DailyCount extends DurableObject {
  async take(limit: number): Promise<boolean> {
    // Workers AI 的免費額度在 UTC 零點重算，這裡用同一個時間
    const today = new Date().toISOString().slice(0, 10);
    const saved = await this.ctx.storage.get<{ day: string; used: number }>('count');
    const used = saved?.day === today ? saved.used : 0;
    if (!(used < limit)) return false;
    await this.ctx.storage.put('count', { day: today, used: used + 1 });
    return true;
  }
}

export default {
  fetch(request, bindings) {
    const { DAILY_COUNT, ...rest } = bindings;
    return handle(request, { ...rest, takeOne: (limit) => DAILY_COUNT.get(DAILY_COUNT.idFromName('all')).take(limit) });
  },
} satisfies ExportedHandler<Bindings>;
