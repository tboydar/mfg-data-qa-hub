// 讀題的入口：能用 AI 就請 Worker 讀，讀不成就改用規則，並且把原因留下來給畫面顯示。
// 傳給 Worker 的只有問題文字；身分、權限和資料都不會離開瀏覽器。

import { checkQuery, type StructuredQuery } from '../shared/query.ts';
import { READER_PATH, type ReaderError, type ReaderReply } from '../shared/reader-api.ts';
import { MAX_QUESTION_LENGTH } from '../shared/vocab.ts';
import { readByRules } from './reader-rules.ts';

/** 用規則讀的原因。origin 被擋時瀏覽器讀不到回覆，會落在 network；method 不會發生。 */
export type Fallback = 'preset' | 'not-configured' | 'chosen' | 'network' | Exclude<ReaderError, 'origin' | 'method'>;

export interface Reading {
  by: 'ai' | 'rules';
  /** 用規則讀的原因。AI 讀的時候是 null。 */
  fallback: Fallback | null;
  model: string | null;
  query: StructuredQuery | null;
  /** query 是 null 的原因。 */
  reason: 'no-metric' | 'period' | null;
}

export const FALLBACK_TEXT: Record<Fallback, string> = {
  preset: '開頁時的示範題固定用規則模擬讀題',
  'not-configured': '這個網站沒有接上 AI，用規則模擬讀題',
  chosen: '你選了規則模擬',
  network: '連不到 AI 服務，改用規則模擬',
  timeout: 'AI 太久沒有回應，改用規則模擬',
  quota: '今天的 AI 額度用完了（台灣時間早上 8 點重新計算），改用規則模擬',
  rate_limited: '短時間內問太多次，AI 暫停回應，改用規則模擬',
  bad_output: 'AI 的回覆沒有通過檢查，改用規則模擬',
  model_error: 'AI 服務出錯，改用規則模擬',
  too_long: '問題太長，AI 不收，改用規則模擬',
  bad_request: 'AI 服務看不懂這個要求，改用規則模擬',
};

/** 要比 Worker 等模型的時間長，不然 Worker 說的原因來不及傳回來。 */
export const TIMEOUT_MS = 45_000;

/** 建置時寫進 index.html 的 Worker 網址。沒有設定、或不是 https，就當作沒有接上。 */
export function readerUrl(doc: Document = document): string | null {
  const value = doc.querySelector<HTMLMetaElement>('meta[name="reader-url"]')?.content.trim() ?? '';
  return /^https:\/\/[^\s/]+$/.test(value) || /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(value) ? value : null;
}

function byRules(question: string, fallback: Fallback): Reading {
  const { query, reason } = readByRules(question);
  return { by: 'rules', fallback, model: null, query, reason };
}

type Fetcher = (url: string, init: RequestInit) => Promise<Response>;

export async function readQuestion(question: string, options: { url: string | null; useAi: boolean; fetcher?: Fetcher }): Promise<Reading> {
  if (!options.url) return byRules(question, 'not-configured');
  if (!options.useAi) return byRules(question, 'chosen');

  const fetcher = options.fetcher ?? ((url, init) => fetch(url, init));
  let reply: ReaderReply;
  try {
    const response = await fetcher(options.url + READER_PATH, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question: question.slice(0, MAX_QUESTION_LENGTH) }),
      credentials: 'omit',
      referrerPolicy: 'strict-origin-when-cross-origin',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    reply = (await response.json()) as ReaderReply;
  } catch (error) {
    return byRules(question, error instanceof DOMException && error.name === 'TimeoutError' ? 'timeout' : 'network');
  }

  if (reply?.ok !== true) return byRules(question, reply && Object.hasOwn(FALLBACK_TEXT, reply.error) ? (reply.error as Fallback) : 'model_error');
  const model = String(reply.model ?? '').slice(0, 80);
  if (reply.query === null) return { by: 'ai', fallback: null, model, query: null, reason: reply.reason === 'period' ? 'period' : 'no-metric' };
  // Worker 已經檢查過一次，這裡再檢查一次：前端不假設對方一定是自己那一支 Worker
  const checked = checkQuery(reply.query);
  return checked.ok ? { by: 'ai', fallback: null, model, query: checked.query, reason: null } : byRules(question, 'bad_output');
}
