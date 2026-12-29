import { execFileSync } from 'node:child_process';
import { defineConfig } from 'vite';

// GitHub Pages 把網站放在 /<repo>/ 這個子路徑。base 用相對路徑、路由用 hash，換 repo 名稱或換主機都開得起來。
//
// READER_URL 是讀題 Worker 的網址，例如 https://mfg-data-qa-reader.<子網域>.workers.dev。
// 沒有設定時網站照常運作，讀題固定用規則模擬。這是公開網址，不是密鑰。

function commit(): string {
  if (process.env.GITHUB_SHA) return process.env.GITHUB_SHA.slice(0, 7);
  try {
    return execFileSync('git', ['rev-parse', '--short=7', 'HEAD'], { stdio: ['ignore', 'pipe', 'ignore'] })
      .toString()
      .trim();
  } catch {
    return '';
  }
}

export function readerOrigin(value: string | undefined): string {
  if (!value?.trim()) return '';
  const url = new URL(value.trim());
  const isLocal = url.hostname === 'localhost' || url.hostname === '127.0.0.1';
  if (url.protocol !== 'https:' && !isLocal) throw new Error('READER_URL 要用 https');
  return url.origin;
}

export default defineConfig(({ command }) => {
  const reader = readerOrigin(process.env.READER_URL);
  // 瀏覽器只准連到讀題 Worker；沒有接 Worker 時哪裡都不能連
  const policy = `default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src ${reader || "'none'"}; base-uri 'none'; form-action 'none'`;
  return {
    base: './',
    build: { target: 'es2022' },
    plugins: [
      {
        name: 'page-meta',
        // 放在 charset 之後、其他資源之前：CSP 只管得到寫在它後面的東西
        transformIndexHtml: (page) =>
          page.replace(
            '<!-- page-meta -->',
            [
              // 開發伺服器要用 WebSocket 和行內樣式，所以只在建置時加上 CSP
              ...(command === 'build' ? [`<meta http-equiv="Content-Security-Policy" content="${policy}" />`] : []),
              `<meta name="reader-url" content="${reader}" />`,
              `<meta name="app-commit" content="${commit()}" />`,
            ].join('\n    '),
          ),
      },
    ],
  };
});
