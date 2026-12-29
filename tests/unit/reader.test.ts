import { afterEach, describe, expect, test } from 'bun:test';
import { FALLBACK_TEXT, type Fallback, readerUrl, readQuestion, TIMEOUT_MS } from '../../src/domain/reader.ts';
import type { StructuredQuery } from '../../src/shared/query.ts';
import { AI_TIMEOUT_MS } from '../../worker/src/handle.ts';

const URL = 'https://reader.example';
const QUESTION = '二廠上個月的良率';
const BY_RULES: StructuredQuery = { metrics: ['yield'], from: '2026-11', to: '2026-11', plants: ['P2'], groupBy: null };
const answer = (body: unknown) => async () => ({ json: async () => body }) as Response;

describe('AI 讀題', () => {
  test('用 AI 的查詢，並記下模型；送出去的只有問題文字', async () => {
    const sent: [string, RequestInit][] = [];
    const query: StructuredQuery = { ...BY_RULES, metrics: ['output'] };
    const reading = await readQuestion(QUESTION, {
      url: URL,
      useAi: true,
      fetcher: async (url, init) => {
        sent.push([url, init]);
        return { json: async () => ({ ok: true, query, model: 'model-x' }) } as Response;
      },
    });
    expect(reading).toEqual({ by: 'ai', fallback: null, model: 'model-x', query, reason: null });
    expect(sent[0][0]).toBe(`${URL}/read`);
    expect(JSON.parse(sent[0][1].body as string)).toEqual({ question: QUESTION });
    expect(sent[0][1].credentials).toBe('omit');
  });

  test('AI 說讀完但查不了，不會再偷偷換成規則', async () => {
    expect(
      await readQuestion('天氣', { url: URL, useAi: true, fetcher: answer({ ok: true, query: null, reason: 'no-metric', model: 'm' }) }),
    ).toMatchObject({ by: 'ai', query: null, reason: 'no-metric' });
  });
});

describe('等待時間', () => {
  test('等得到模型第一次啟動，而且頁面等得比 Worker 久', () => {
    expect(AI_TIMEOUT_MS).toBeGreaterThanOrEqual(30_000);
    expect(TIMEOUT_MS).toBeGreaterThan(AI_TIMEOUT_MS);
  });
});

describe('退回規則，並留下原因', () => {
  const cases: [string, Fallback, Parameters<typeof readQuestion>[1]][] = [
    ['沒有接 Worker', 'not-configured', { url: null, useAi: true }],
    ['使用者選規則', 'chosen', { url: URL, useAi: false }],
    ['連不到', 'network', { url: URL, useAi: true, fetcher: async () => Promise.reject(new TypeError('Failed to fetch')) }],
    ['逾時', 'timeout', { url: URL, useAi: true, fetcher: async () => Promise.reject(new DOMException('', 'TimeoutError')) }],
    ['額度用完', 'quota', { url: URL, useAi: true, fetcher: answer({ ok: false, error: 'quota' }) }],
    ['問太快', 'rate_limited', { url: URL, useAi: true, fetcher: answer({ ok: false, error: 'rate_limited' }) }],
    ['沒看過的錯誤代號', 'model_error', { url: URL, useAi: true, fetcher: answer({ ok: false, error: 'toString' }) }],
    ['回覆是 null', 'model_error', { url: URL, useAi: true, fetcher: answer(null) }],
    [
      '查詢沒通過檢查',
      'bad_output',
      { url: URL, useAi: true, fetcher: answer({ ok: true, query: { ...BY_RULES, metrics: ['salary'] }, model: 'm' }) },
    ],
  ];
  for (const [name, fallback, options] of cases) {
    test(name, async () => {
      expect(await readQuestion(QUESTION, options)).toEqual({ by: 'rules', fallback, model: null, query: BY_RULES, reason: null });
      expect(FALLBACK_TEXT[fallback]).toContain('規則模擬');
    });
  }
});

describe('Worker 網址', () => {
  afterEach(() => document.querySelector('meta[name="reader-url"]')?.remove());
  const withMeta = (content: string): string | null => {
    document.querySelector('meta[name="reader-url"]')?.remove();
    const meta = document.createElement('meta');
    meta.name = 'reader-url';
    meta.content = content;
    document.head.append(meta);
    return readerUrl();
  };
  test('只收 https 的主機，或本機開發用的網址', () => {
    expect(readerUrl()).toBeNull();
    expect(withMeta('')).toBeNull();
    expect(withMeta('http://reader.example')).toBeNull();
    expect(withMeta('javascript:alert(1)')).toBeNull();
    expect(withMeta(URL)).toBe(URL);
    expect(withMeta('http://localhost:8787')).toBe('http://localhost:8787');
  });
});
