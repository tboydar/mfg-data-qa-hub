import { expect, type Page, test } from '@playwright/test';

// 用接了 AI 的那一份建置來測。Worker 的回覆由測試提供，所以這裡驗證的是畫面和退回的行為，不是模型讀得準不準。
test.skip(!!process.env.E2E_BASE_URL, '只測本機建置');
test.use({ baseURL: 'http://localhost:4174/' });

const WORKER = 'https://reader.example/read';

async function worker(page: Page, status: number, body: unknown): Promise<string[]> {
  const sent: string[] = [];
  await page.route(WORKER, async (route) => {
    const headers = { 'Access-Control-Allow-Origin': 'http://localhost:4174', 'Access-Control-Allow-Headers': 'Content-Type' };
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    sent.push(route.request().postData() ?? '');
    return route.fulfill({ status, headers, json: body });
  });
  return sent;
}

const ask = async (page: Page, question: string): Promise<void> => {
  await page.locator('#question').fill(question);
  await page.locator('#ask-submit').click();
  await expect(page.locator('#pending')).toHaveCount(0);
};

test('AI 讀題：寫明是 AI 讀的，送出去的只有問題', async ({ page }, info) => {
  const query = { metrics: ['yield'], from: '2026-11', to: '2026-11', plants: ['P2'], groupBy: null };
  const sent = await worker(page, 200, { ok: true, query, model: 'test-model' });
  await page.goto('./#/ask');
  await ask(page, '二廠最近做得好不好');
  await expect(page.locator('#reader')).toContainText('AI 讀題');
  await expect(page.locator('#reader')).toContainText('test-model');
  await expect(page.locator('#answer tbody tr')).toHaveCount(1);
  expect(sent).toEqual([JSON.stringify({ question: '二廠最近做得好不好' })]);
  await page.screenshot({ path: `screenshots/${info.project.name}-ai-answered.png`, fullPage: true });
});

for (const [name, status, body, text] of [
  ['額度用完', 429, { ok: false, error: 'quota' }, '今天的 AI 額度用完了'],
  ['問太快', 429, { ok: false, error: 'rate_limited' }, '短時間內問太多次'],
  ['模型回覆不合格', 502, { ok: false, error: 'bad_output' }, 'AI 的回覆沒有通過檢查'],
] as const) {
  test(`${name}：改用規則，答案照樣出來`, async ({ page }, info) => {
    await worker(page, status, body);
    await page.goto('./#/ask');
    await ask(page, '二廠上個月的良率');
    await expect(page.locator('#reader')).toContainText('規則模擬');
    await expect(page.locator('#reader')).toContainText(text);
    await expect(page.locator('#answer .value')).toHaveText(/%$/);
    if (body.error === 'quota') await page.screenshot({ path: `screenshots/${info.project.name}-ai-quota.png`, fullPage: true });
  });
}

test('等模型啟動時，畫面說明為什麼要等', async ({ page }) => {
  let release = (): void => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(WORKER, async (route) => {
    await held;
    await route.abort();
  });
  await page.goto('./#/ask');
  await page.locator('#question').fill('二廠上個月的良率');
  await page.locator('#ask-submit').click();
  await expect(page.locator('#pending')).toContainText('模型要先啟動');
  release();
  await expect(page.locator('#pending')).toHaveCount(0);
});

test('連不到 Worker：改用規則', async ({ page }) => {
  await page.route(WORKER, (route) => route.abort());
  await page.goto('./#/ask');
  await ask(page, '二廠上個月的良率');
  await expect(page.locator('#reader')).toContainText('連不到 AI 服務');
  await expect(page.locator('#answer .value')).toHaveText(/%$/);
});

test('選了規則模擬就不會呼叫 Worker', async ({ page }) => {
  const sent = await worker(page, 200, { ok: false, error: 'model_error' });
  await page.goto('./#/ask');
  await page.locator('#reader-rules').check();
  await ask(page, '各廠良率');
  await expect(page.locator('#reader')).toContainText('你選了規則模擬');
  expect(sent).toEqual([]);
});
