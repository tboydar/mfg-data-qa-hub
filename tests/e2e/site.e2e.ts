import AxeBuilder from '@axe-core/playwright';
import { expect, type Page, test } from '@playwright/test';

const PAGES = [
  ['overview', '工廠總覽'],
  ['ask', '問數據'],
  ['report', '月報表'],
  ['metrics', '指標口徑'],
  ['sources', '資料來源'],
  ['access', '權限設定'],
  ['log', '查詢紀錄'],
  ['about', '關於'],
] as const;

/** 收集頁面上的錯誤，包含被 CSP 擋下的東西。 */
function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => message.type() === 'error' && errors.push(message.text()));
  return errors;
}

for (const [path, title] of PAGES) {
  test(`${title}：版面、無障礙、沒有錯誤`, async ({ page }, info) => {
    const errors = watchErrors(page);
    await page.goto(`./#/${path}`);
    await expect(page.locator('h1')).toHaveText(path === 'about' ? '關於這個 Demo' : title);
    // 3D 場景下載完才有標籤；手機預設是平面圖
    if (path === 'overview' && info.project.name === 'desktop') await expect(page.locator('#scene canvas')).toBeVisible();
    await page.screenshot({ path: `screenshots/${info.project.name}-${path}.png`, fullPage: true });

    // 整頁不能左右捲；寬的表格只能在自己的框裡捲
    const extra = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(extra).toBe(0);

    // 可以左右捲的表格不能把字擠成一字一行
    const squeezed = await page.evaluate(() =>
      [...document.querySelectorAll('.scroll th, .scroll td')].flatMap((cell) => {
        const walker = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT);
        const found: string[] = [];
        while (walker.nextNode()) {
          const text = walker.currentNode.textContent!.trim();
          const range = document.createRange();
          range.selectNodeContents(walker.currentNode);
          const lines = range.getClientRects().length;
          if (lines > 1 && text.length / lines < 3) found.push(text);
        }
        return found;
      }),
    );
    expect(squeezed).toEqual([]);

    // 手機上一列一塊的表格，值要全部排在欄名右邊
    if (info.project.name === 'phone') {
      const fallen = await page.evaluate(() =>
        [...document.querySelectorAll('.stack td[data-label] > *')]
          .filter((value) => value.getClientRects()[0].left < value.parentElement!.getBoundingClientRect().left + 96)
          .map((value) => value.textContent),
      );
      expect(fallen).toEqual([]);
    }

    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' | ')}`)).toEqual([]);
    expect(errors).toEqual([]);
  });
}

test('預設身分的主要流程：看依據、換題目、換身分、查紀錄', async ({ page }, info) => {
  const errors = watchErrors(page);
  await page.goto('./#/ask');
  await expect(page.locator('#role')).toHaveValue('plant');
  await expect(page.locator('#answer tr[data-metric="yield"] .value')).toHaveText(/^\d+\.\d%$/);
  await expect(page.locator('#answer tr[data-metric="margin"]')).toContainText('不可看');

  await page.locator('#evidence-1').click();
  await page.locator('#tab-formula').click();
  await expect(page.locator('#worked')).toContainText('÷');
  await page.screenshot({ path: `screenshots/${info.project.name}-ask-formula.png`, fullPage: true });

  // 分頁可以用鍵盤左右鍵切換
  await page.locator('#tab-formula').press('ArrowRight');
  await expect(page.locator('#tab-record')).toBeFocused();
  await expect(page.locator('#sql')).toContainText('SELECT');

  await page.locator('#question').fill('上一季各廠的毛利率');
  await page.locator('#question').press('Enter');
  await expect(page.locator('#result-title')).toHaveText('上一季各廠的毛利率');
  await expect(page.locator('#answer .value')).toHaveCount(0);

  await page.locator('#role').selectOption('finance');
  await expect(page.locator('#answer .value')).toHaveCount(1);
  await expect(page.locator('#groups tbody tr')).toHaveCount(3);
  await page.screenshot({ path: `screenshots/${info.project.name}-ask-finance.png`, fullPage: true });

  await page.getByRole('link', { name: '查詢紀錄', exact: true }).first().click();
  await expect(page.locator('h1')).toBeFocused();
  await expect(page.locator('#log tbody tr').first()).toContainText('上一季各廠的毛利率');
  expect(errors).toEqual([]);
});

test('重新整理後紀錄還在，恢復示範資料後回到一開始', async ({ page }) => {
  await page.goto('./#/ask');
  await page.locator('#example-2').click();
  await expect(page.locator('#result-title')).toHaveText('今年每個月的良率');
  await page.reload();
  await expect(page.locator('#result-title')).toHaveText('今年每個月的良率');
  await page.locator('#reset').click();
  await expect(page.locator('#result-title')).toContainText('毛利率');
  await expect(page.locator('#toast')).toContainText('已恢復示範資料');
});

test('資料管理員改權限，廠長那邊立刻生效', async ({ page }, info) => {
  await page.goto('./#/access');
  await page.locator('#role').selectOption('steward');
  await page.locator('#grant-plant-price').selectOption('read');
  await page.locator('#grant-plant-cost').selectOption('read');
  await expect(page.locator('#derived tr[data-metric="margin"] td[data-role="plant"]')).toContainText('可看');
  await page.screenshot({ path: `screenshots/${info.project.name}-access-steward.png`, fullPage: true });
  await page.locator('#role').selectOption('plant');
  await page.goto('./#/ask');
  await expect(page.locator('#answer tr[data-metric="margin"] .value')).toHaveText(/%$/);
});

test('沒有接 AI 的版本：不連任何外部網址，並寫明是規則模擬', async ({ page, baseURL }) => {
  const outside: string[] = [];
  page.on('request', (request) => !request.url().startsWith(new URL(baseURL!).origin) && outside.push(request.url()));
  await page.goto('./#/ask');
  test.skip((await page.locator('meta[name="reader-url"]').getAttribute('content')) !== '', '這個網站接了 AI');
  await page.locator('#example-0').click();
  await expect(page.locator('#reader')).toContainText('這個網站沒有接上 AI');
  await expect(page.locator('#reader-ai')).toHaveCount(0);
  expect(outside).toEqual([]);
});
