import { expect, type Page, test } from '@playwright/test';

// 工廠總覽：3D 廠區、平面圖、圖表的提示框。3D 只在電腦尺寸測，手機預設就是平面圖。

const sceneFiles = (page: Page): string[] => {
  const files: string[] = [];
  page.on('request', (request) => /campus/.test(request.url()) && files.push(request.url()));
  return files;
};

/** 讀畫布上的像素，確定真的畫了東西，不是一塊空白。 */
const colors = (page: Page): Promise<number> =>
  page.evaluate(async () => {
    const canvas = document.querySelector<HTMLCanvasElement>('#scene canvas')!;
    // 畫布不保留上一格，所以轉一下讓它重畫，在同一格裡讀
    document.querySelector<HTMLElement>('#turn-right')!.click();
    return new Promise<number>((resolve) => {
      requestAnimationFrame(() => {
        const copy = document.createElement('canvas');
        copy.width = 64;
        copy.height = 32;
        const context = copy.getContext('2d')!;
        context.drawImage(canvas, 0, 0, 64, 32);
        const { data } = context.getImageData(0, 0, 64, 32);
        const seen = new Set<string>();
        for (let i = 0; i < data.length; i += 4) seen.add(`${data[i] >> 4},${data[i + 1] >> 4},${data[i + 2] >> 4}`);
        resolve(seen.size);
      });
    });
  });

test.describe('3D 廠區', () => {
  test.skip(({ isMobile }) => isMobile, '手機預設是平面圖');

  test('只在工廠總覽下載 three.js', async ({ page }) => {
    const files = sceneFiles(page);
    await page.goto('./#/ask');
    await expect(page.locator('#answer')).toBeVisible();
    expect(files).toEqual([]);
    await page.goto('./#/overview');
    await expect(page.locator('#scene canvas')).toBeVisible();
    expect(files.length).toBeGreaterThan(0);
  });

  test('真的有畫出場景，標籤點得到，離開後畫布釋放', async ({ page }, info) => {
    await page.goto('./');
    await page.locator('#role').selectOption('finance');
    await expect(page.locator('#scene canvas')).toBeVisible();
    await expect(page.locator('.tag')).toHaveCount(6);
    expect(await colors(page)).toBeGreaterThan(12);

    await page.locator('#tag-P3-A').click();
    await expect(page.locator('#line-title')).toHaveText('控制板');
    await expect(page.locator('#tag-P3-A')).toHaveAttribute('aria-pressed', 'true');
    await page.waitForTimeout(600);
    await page.screenshot({ path: `screenshots/${info.project.name}-overview-finance.png`, fullPage: true });

    // 瀏覽器最多留 16 個 WebGL 畫布。來回換頁超過這個次數，不能抱怨開太多。
    // 測試機沒有顯示卡，每次重建場景要一秒多，所以時間放寬、視窗縮小
    test.slow();
    await page.setViewportSize({ width: 1100, height: 700 });
    const warnings: string[] = [];
    page.on('console', (message) => /WebGL/i.test(message.text()) && /context/i.test(message.text()) && warnings.push(message.text()));
    for (let i = 0; i < 18; i++) {
      await page.goto('./#/report');
      await expect(page.locator('canvas')).toHaveCount(0);
      await page.goto('./#/overview');
      await expect(page.locator('#scene canvas')).toHaveCount(1);
    }
    expect(warnings).toEqual([]);
  });

  test('業務看不到產量，圖上改用出貨數量；資料管理員只看得到位置', async ({ page }, info) => {
    await page.goto('./');
    await page.locator('#role').selectOption('sales');
    await expect(page.locator('#scene-key')).toContainText('出貨數量');
    await expect(page.locator('#watch-yield')).toBeDisabled();
    await page.waitForTimeout(600);
    await page.screenshot({ path: `screenshots/${info.project.name}-overview-sales.png`, fullPage: true });
    await page.locator('#role').selectOption('steward');
    await expect(page.locator('#overview-head')).toContainText('看不到各產線的數字');
    for (const tag of await page.locator('.tag-size').all()) await expect(tag).toHaveText('＊＊＊');
    await page.waitForTimeout(600);
    await page.screenshot({ path: `screenshots/${info.project.name}-overview-steward.png`, fullPage: true });
  });

  test('可以切成平面圖，內容一樣', async ({ page }, info) => {
    await page.goto('./');
    await page.locator('#role').selectOption('finance');
    await expect(page.locator('.tag')).toHaveCount(6);
    const tags = await page.locator('.tag-size').allTextContents();
    await page.locator('#mode-plan').click();
    await expect(page.locator('canvas')).toHaveCount(0);
    expect((await page.locator('.plan-size').allTextContents()).sort()).toEqual(tags.sort());
    await page.screenshot({ path: `screenshots/${info.project.name}-overview-plan.png`, fullPage: true });
  });
});

test('使用者設定減少動態時先給平面圖，不下載 three.js', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ baseURL, reducedMotion: 'reduce', viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  const files = sceneFiles(page);
  await page.goto('./');
  await expect(page.locator('#scene-plan')).toBeVisible();
  expect(files).toEqual([]);
  await context.close();
});

test('瀏覽器不支援 WebGL 時改用平面圖，並寫明原因', async ({ page }) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, ...rest: unknown[]) {
      return kind.startsWith('webgl') ? null : Reflect.apply(original, this, [kind, ...rest]);
    } as typeof original;
  });
  await page.goto('./');
  await expect(page.locator('#scene-plan')).toBeVisible();
  await expect(page.locator('#mode-note')).toContainText('不能顯示 3D');
});

test('月份滑桿用鍵盤可以拉，整頁數字一起換', async ({ page }) => {
  await page.goto('./');
  await expect(page.locator('#month-name')).toHaveText('2026 年 11 月');
  const before = await page.locator('#cards .kpi-value').first().textContent();
  await page.locator('#month').focus();
  await page.keyboard.press('ArrowLeft');
  await expect(page.locator('#month-name')).toHaveText('2026 年 10 月');
  await expect(page.locator('#month')).toBeFocused();
  expect(await page.locator('#cards .kpi-value').first().textContent()).not.toBe(before);
});

test('圖表可以用鍵盤逐點看數字', async ({ page }, info) => {
  await page.goto('./#/report');
  const chart = page.locator('#trend-yield');
  await chart.focus();
  await page.keyboard.press('ArrowLeft');
  await expect(page.locator('#tip')).toHaveClass(/is-shown/);
  await expect(page.locator('#tip')).toContainText(/\d+\.\d%/);
  const box = (await page.locator('#tip').boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize()!.width);
  await page.screenshot({ path: `screenshots/${info.project.name}-report-tip.png` });
});
