import { defineConfig, devices } from '@playwright/test';

// 瀏覽器測試。同一套測試在電腦和手機兩種尺寸各跑一次，並把每一頁的畫面存到 screenshots/。
// bun run test:e2e 會先建置兩份測試用的網站：plain 沒有接 AI；ai 接到一個假的 Worker 網址，回覆由測試提供。
// 所以不管 READER_URL 有沒有設定，測試都不會呼叫真的模型，也不會用掉額度。
// 也可以對已經上線的網站跑：E2E_BASE_URL=<網址> bunx playwright test site

const external = process.env.E2E_BASE_URL;
const ci = !!process.env.CI;
// 兩份網站要同時開。Vite 預設一個專案只准一個 preview，所以要加 --bypass-lock
const site = (dir: string, port: number) => ({
  command: `bunx vite preview --outDir ${dir} --port ${port} --strictPort --bypass-lock`,
  url: `http://localhost:${port}/`,
  reuseExistingServer: !ci,
});

export default defineConfig({
  testDir: './tests/e2e',
  // 不用 *.test.ts，免得被 bun test 當成單元測試
  testMatch: '**/*.e2e.ts',
  fullyParallel: true,
  forbidOnly: ci,
  retries: ci ? 1 : 0,
  reporter: ci ? [['github'], ['list']] : 'list',
  use: {
    baseURL: external ?? 'http://localhost:4173/',
    locale: 'zh-TW',
    trace: 'retain-on-failure',
    // 本機用已經安裝的 Chrome；CI 用 playwright install 裝的 Chromium
    channel: ci ? undefined : 'chrome',
    // CI 的機器沒有顯示卡，3D 用軟體畫
    launchOptions: ci ? { args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] } : {},
  },
  projects: [
    { name: 'desktop', use: { viewport: { width: 1280, height: 800 } } },
    { name: 'phone', use: { ...devices['Pixel 7'], viewport: { width: 390, height: 844 } } },
  ],
  webServer: external ? undefined : [site('dist-e2e/plain', 4173), site('dist-e2e/ai', 4174)],
});
