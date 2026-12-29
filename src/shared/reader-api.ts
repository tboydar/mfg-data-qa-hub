// 前端和 Worker 之間的約定。Worker 只收問題文字，只回結構化查詢或錯誤代號。

import type { StructuredQuery } from './query.ts';

export const READER_PATH = '/read';

/** Worker 用的模型。關於頁寫的名稱也是這一個，換模型只要改這裡。 */
export const MODEL = '@cf/zai-org/glm-4.7-flash';

/** Worker 會回的錯誤代號。前端照代號決定要在畫面上寫什麼。 */
export type ReaderError = 'origin' | 'method' | 'too_long' | 'bad_request' | 'rate_limited' | 'quota' | 'timeout' | 'bad_output' | 'model_error';

export type ReaderReply =
  | { ok: true; query: StructuredQuery; model: string }
  /** 模型讀完了，但問題不在這九個指標的範圍，或期間沒有資料。 */
  | { ok: true; query: null; reason: 'no-metric' | 'period'; model: string }
  | { ok: false; error: ReaderError };
