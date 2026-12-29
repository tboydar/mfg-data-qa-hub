// 讀題 Worker：收一句問題，請 Workers AI 轉成結構化查詢，檢查過再回傳。
//
// 它不知道問的人是誰，也沒有任何工廠資料；數字、權限和來源全部由前端的程式計算。
// 問題內容不寫進紀錄，出錯時只記錯誤代號。
// 和 Cloudflare 有關的只有 Env 這幾個介面，接綁定的地方在 index.ts，所以單元測試可以直接呼叫 handle()。

import type { ReaderError, ReaderReply } from '../../src/shared/reader-api.ts';
import { MODEL, READER_PATH } from '../../src/shared/reader-api.ts';
import { MAX_QUESTION_LENGTH } from '../../src/shared/vocab.ts';
import { buildRequest, parseReply } from './prompt.ts';

export interface RateLimiter {
  limit(options: { key: string }): Promise<{ success: boolean }>;
}

export interface Env {
  AI: { run(model: string, input: unknown): Promise<unknown> };
  /** 每個來源 IP 的上限，擋單一使用者連點。 */
  PER_CLIENT: RateLimiter;
  /** 所有人合計的上限，擋很多人（或換 IP 的程式）一起用掉當天額度。 */
  EVERYONE: RateLimiter;
  /** 全站當天的次數上限；拿到 true 才能呼叫模型。每分鐘的上限是概略值，費用靠這一個守。 */
  takeOne(limit: number): Promise<boolean>;
  /** 全站一天最多讀幾題。算法見 docs/adr/0005。設成 0 就完全不呼叫模型。 */
  DAILY_READS: string;
  /** 允許呼叫的網站，用逗號分隔，例如 https://tboydar.github.io。 */
  ALLOWED_ORIGINS: string;
}

const MAX_BODY_BYTES = 2048;
/** 模型一陣子沒人用會先啟動，實測第一次等過 26.7 秒，之後約 1 到 2 秒。 */
export const AI_TIMEOUT_MS = 40_000;

const STATUS: Record<ReaderError, number> = {
  origin: 403,
  method: 405,
  too_long: 413,
  bad_request: 400,
  rate_limited: 429,
  quota: 429,
  timeout: 504,
  bad_output: 502,
  model_error: 502,
};

const allowedOrigin = (request: Request, env: Env): string | null => {
  const origin = request.headers.get('Origin');
  const list = env.ALLOWED_ORIGINS.split(',').map((item) => item.trim());
  return origin && list.includes(origin) ? origin : null;
};

function respond(body: ReaderReply | { ok: true; model: string }, status: number, origin: string | null): Response {
  const headers = new Headers({
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    Vary: 'Origin',
  });
  if (origin) headers.set('Access-Control-Allow-Origin', origin);
  return new Response(JSON.stringify(body), { status, headers });
}

/** Workers AI 用完當天免費額度時回 3036；其他錯誤一律當成模型出錯。 */
export function errorCode(error: unknown): ReaderError {
  const message = error instanceof Error ? error.message : String(error);
  if (message === 'timeout') return 'timeout';
  return /\b3036\b|daily free allocation/i.test(message) ? 'quota' : 'model_error';
}

async function withTimeout<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('timeout')), ms);
  });
  try {
    return await Promise.race([work, late]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

async function readBody(request: Request): Promise<{ question: string } | { error: ReaderError }> {
  if (Number(request.headers.get('Content-Length') ?? 0) > MAX_BODY_BYTES) return { error: 'too_long' };
  const text = await request.text();
  if (text.length > MAX_BODY_BYTES) return { error: 'too_long' };
  let question: unknown;
  try {
    question = (JSON.parse(text) as { question?: unknown } | null)?.question;
  } catch {
    return { error: 'bad_request' };
  }
  if (typeof question !== 'string' || !question.trim()) return { error: 'bad_request' };
  return question.length > MAX_QUESTION_LENGTH ? { error: 'too_long' } : { question: question.trim() };
}

export async function handle(request: Request, env: Env, timeoutMs = AI_TIMEOUT_MS): Promise<Response> {
  const { pathname } = new URL(request.url);
  // 部署後用 curl 確認活著，不會呼叫模型
  if (pathname === '/health' && request.method === 'GET') return respond({ ok: true, model: MODEL }, 200, null);
  if (pathname !== READER_PATH) return new Response('Not found', { status: 404 });

  const origin = allowedOrigin(request, env);
  const fail = (error: ReaderError): Response => respond({ ok: false, error }, STATUS[error], origin);
  if (!origin) return fail('origin');
  if (request.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: {
        'Access-Control-Allow-Origin': origin,
        'Access-Control-Allow-Methods': 'POST',
        'Access-Control-Allow-Headers': 'Content-Type',
        'Access-Control-Max-Age': '86400',
        Vary: 'Origin',
      },
    });
  }
  if (request.method !== 'POST') return fail('method');

  const body = await readBody(request);
  if ('error' in body) return fail(body.error);

  const client = await env.PER_CLIENT.limit({ key: request.headers.get('CF-Connecting-IP') ?? 'unknown' });
  if (!client.success || !(await env.EVERYONE.limit({ key: 'all' })).success) return fail('rate_limited');

  let reply: unknown;
  try {
    if (!(await env.takeOne(Number(env.DAILY_READS)))) return fail('quota');
    reply = await withTimeout(env.AI.run(MODEL, buildRequest(body.question)), timeoutMs);
  } catch (error) {
    const code = errorCode(error);
    console.error(`reader: ${code}`);
    return fail(code);
  }

  const checked = parseReply(reply);
  if (checked.ok) return respond({ ok: true, query: checked.query, model: MODEL }, 200, origin);
  if (checked.reason === 'shape') return fail('bad_output');
  return respond({ ok: true, query: null, reason: checked.reason, model: MODEL }, 200, origin);
}
