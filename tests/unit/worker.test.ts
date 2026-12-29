import { afterEach, beforeEach, describe, expect, spyOn, test } from 'bun:test';
import { MODEL, type ReaderReply } from '../../src/shared/reader-api.ts';
import { METRIC_IDS } from '../../src/shared/vocab.ts';
import { type Env, errorCode, handle } from '../../worker/src/handle.ts';
import { buildRequest, parseReply } from '../../worker/src/prompt.ts';

const SITE = 'https://site.example';
const GOOD = { metrics: ['yield'], from: '2026-11', to: '2026-11', plants: ['P2'], groupBy: 'none' };
const toolCall = (args: unknown, name = 'read_question'): unknown => ({
  choices: [{ message: { tool_calls: [{ function: { name, arguments: JSON.stringify(args) } }] } }],
});

interface Fake {
  env: Env;
  calls: unknown[];
  keys: string[];
  /** 每次去扣當天次數時帶的上限 */
  taken: number[];
}
function fake(options: { reply?: unknown; error?: Error; client?: boolean; everyone?: boolean; daily?: () => Promise<boolean> } = {}): Fake {
  const calls: unknown[] = [];
  const keys: string[] = [];
  const taken: number[] = [];
  const limiter = (success: boolean) => ({
    limit: async ({ key }: { key: string }) => {
      keys.push(key);
      return { success };
    },
  });
  return {
    calls,
    keys,
    taken,
    env: {
      DAILY_READS: '100',
      takeOne: async (limit) => {
        taken.push(limit);
        return options.daily ? options.daily() : true;
      },
      ALLOWED_ORIGINS: `https://other.example, ${SITE}`,
      PER_CLIENT: limiter(options.client ?? true),
      EVERYONE: limiter(options.everyone ?? true),
      AI: {
        run: async (_model, input) => {
          calls.push(input);
          if (options.error) throw options.error;
          return options.reply ?? toolCall(GOOD);
        },
      },
    },
  };
}

// happy-dom 的 Request 照瀏覽器規則不准設定 Origin，所以用最小的物件代替
function request(body: unknown, init: { method?: string; origin?: string | null; path?: string; length?: number } = {}): Request {
  const headers = new Map<string, string>([['cf-connecting-ip', '192.0.2.1']]);
  const origin = init.origin === undefined ? SITE : init.origin;
  if (origin) headers.set('origin', origin);
  if (init.length) headers.set('content-length', String(init.length));
  return {
    url: `https://reader.example${init.path ?? '/read'}`,
    method: init.method ?? 'POST',
    headers: { get: (name: string) => headers.get(name.toLowerCase()) ?? null },
    text: async () => (typeof body === 'string' ? body : JSON.stringify(body)),
  } as unknown as Request;
}

const read = async (response: Response): Promise<[number, ReaderReply]> => [response.status, (await response.json()) as ReaderReply];

let errors: ReturnType<typeof spyOn>;
beforeEach(() => {
  errors = spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => errors.mockRestore());

describe('讀得懂的問題', () => {
  test('回傳檢查過的查詢和模型名稱', async () => {
    const { env, calls, taken } = fake();
    const response = await handle(request({ question: '  二廠上個月的良率 ' }), env);
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe(SITE);
    expect(await read(response)).toEqual([
      200,
      { ok: true, model: MODEL, query: { metrics: ['yield'], from: '2026-11', to: '2026-11', plants: ['P2'], groupBy: null } },
    ]);
    expect((calls[0] as { messages: { content: string }[] }).messages[1].content).toBe('二廠上個月的良率');
    expect(taken).toEqual([100]);
  });

  test('模型多塞的數字和說明不會傳回前端', async () => {
    const { env } = fake({ reply: toolCall({ ...GOOD, value: 99.9, note: '良率很好' }) });
    const [, body] = await read(await handle(request({ question: '良率' }), env));
    expect(JSON.stringify(body)).not.toMatch(/99\.9|良率很好/);
  });

  test('沒有指標、期間超出範圍，照實說讀完了但不能查', async () => {
    expect((await read(await handle(request({ question: '天氣' }), fake({ reply: toolCall({ ...GOOD, metrics: [] }) }).env)))[1]).toEqual({
      ok: true,
      query: null,
      reason: 'no-metric',
      model: MODEL,
    });
    expect(
      (await read(await handle(request({ question: '2020 年良率' }), fake({ reply: toolCall({ ...GOOD, from: '2020-01', to: '2020-12' }) }).env)))[1],
    ).toEqual({
      ok: true,
      query: null,
      reason: 'period',
      model: MODEL,
    });
  });
});

describe('擋下來的要求都不會呼叫模型', () => {
  const cases: [string, Request, number, string][] = [
    ['別的網站', request({ question: '良率' }, { origin: 'https://evil.example' }), 403, 'origin'],
    ['沒有帶 Origin', request({ question: '良率' }, { origin: null }), 403, 'origin'],
    ['名字只是開頭像', request({ question: '良率' }, { origin: `${SITE}.evil.example` }), 403, 'origin'],
    ['GET', request('', { method: 'GET' }), 405, 'method'],
    ['問題超過 200 字', request({ question: '良'.repeat(201) }), 413, 'too_long'],
    ['內容太大', request({ question: '良率', padding: 'x'.repeat(3000) }), 413, 'too_long'],
    ['標頭就說太大', request({ question: '良率' }, { length: 50_000 }), 413, 'too_long'],
    ['不是 JSON', request('良率'), 400, 'bad_request'],
    ['沒有問題', request({ question: '   ' }), 400, 'bad_request'],
    ['問題不是文字', request({ question: ['良率'] }), 400, 'bad_request'],
    ['內容是 null', request('null'), 400, 'bad_request'],
  ];
  for (const [name, input, status, error] of cases) {
    test(name, async () => {
      const { env, calls, taken } = fake();
      expect(await read(await handle(input, env))).toEqual([status, { ok: false, error } as ReaderReply]);
      expect(calls).toHaveLength(0);
      expect(taken).toHaveLength(0);
    });
  }

  test('單一使用者超過上限時，不會再去扣所有人的次數', async () => {
    const { env, calls, keys, taken } = fake({ client: false });
    expect(await read(await handle(request({ question: '良率' }), env))).toEqual([429, { ok: false, error: 'rate_limited' }]);
    expect(keys).toEqual(['192.0.2.1']);
    expect(calls).toHaveLength(0);
    expect(taken).toHaveLength(0);
  });

  test('所有人合計超過上限', async () => {
    const { env, calls, keys } = fake({ everyone: false });
    expect((await read(await handle(request({ question: '良率' }), env)))[0]).toBe(429);
    expect(keys).toEqual(['192.0.2.1', 'all']);
    expect(calls).toHaveLength(0);
  });

  test('當天的次數用完', async () => {
    const { env, calls } = fake({ daily: async () => false });
    expect(await read(await handle(request({ question: '良率' }), env))).toEqual([429, { ok: false, error: 'quota' }]);
    expect(calls).toHaveLength(0);
  });

  test('計數壞掉時寧可不問，也不要沒有上限', async () => {
    const { env, calls } = fake({ daily: () => Promise.reject(new Error('storage')) });
    expect(await read(await handle(request({ question: '良率' }), env))).toEqual([502, { ok: false, error: 'model_error' }]);
    expect(calls).toHaveLength(0);
  });
});

describe('模型出錯', () => {
  test('額度用完、逾時、其他錯誤分開回報，問題內容不寫進紀錄', async () => {
    const ask = { question: '機密的良率問題' };
    expect(
      await read(await handle(request(ask), fake({ error: new Error('3036: You have used up your daily free allocation of 10,000 neurons') }).env)),
    ).toEqual([429, { ok: false, error: 'quota' }]);
    expect(await read(await handle(request(ask), fake({ error: new Error('3040: Capacity temporarily exceeded') }).env))).toEqual([
      502,
      { ok: false, error: 'model_error' },
    ]);
    const slow = fake();
    slow.env.AI.run = () => new Promise(() => {});
    expect(await read(await handle(request(ask), slow.env, 5))).toEqual([504, { ok: false, error: 'timeout' }]);
    expect(errors.mock.calls.map((call: unknown[]) => call.join())).toEqual(['reader: quota', 'reader: model_error', 'reader: timeout']);
  });

  test('錯誤代號只認完整的 3036', () => {
    expect(errorCode('AiError 3036')).toBe('quota');
    expect(errorCode(new Error('request 130360 failed'))).toBe('model_error');
  });

  test('回覆不合格就說不合格，不猜', () => {
    for (const reply of [
      null,
      {},
      { choices: [{ message: { content: '二廠良率是 96%' } }] },
      toolCall(GOOD, 'other_tool'),
      toolCall({ ...GOOD, metrics: ['salary'] }),
      toolCall({ ...GOOD, plants: ['P9'] }),
      toolCall({ ...GOOD, from: '上個月' }),
      { tool_calls: [{ name: 'read_question', arguments: '{壞掉的 JSON' }] },
    ])
      expect(parseReply(reply)).toEqual({ ok: false, reason: 'shape' });
  });

  test('兩種回覆格式都收', () => {
    expect(parseReply({ tool_calls: [{ name: 'read_question', arguments: GOOD }] })).toEqual(parseReply(toolCall(GOOD)));
  });
});

test('/health 不呼叫模型；其他路徑 404；預檢只對允許的網站放行', async () => {
  const { env, calls } = fake();
  expect((await handle(request('', { method: 'GET', path: '/health', origin: null }), env)).status).toBe(200);
  expect((await handle(request('', { method: 'GET', path: '/', origin: null }), env)).status).toBe(404);
  expect((await handle(request('', { method: 'OPTIONS' }), env)).status).toBe(204);
  expect((await handle(request('', { method: 'OPTIONS', origin: 'https://evil.example' }), env)).status).toBe(403);
  expect(calls).toHaveLength(0);
});

test('給模型的指示列出全部指標，而且說清楚不要回答數字', () => {
  const { messages, tools } = buildRequest('良率') as {
    messages: { content: string }[];
    tools: { function: { parameters: { properties: { metrics: { items: { enum: string[] } } } } } }[];
  };
  for (const id of METRIC_IDS) expect(messages[0].content).toContain(`- ${id}：`);
  expect(messages[0].content).toContain('不要輸出任何數字');
  expect(tools[0].function.parameters.properties.metrics.items.enum).toEqual([...METRIC_IDS]);
});
