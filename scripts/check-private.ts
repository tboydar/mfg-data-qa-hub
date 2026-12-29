// 公開前的檢查：掃 git 追蹤的檔案，擋下密鑰、帳號、真實信箱、行銷用語和沒收乾淨的東西。
// 執行：bun run check:private。CI 每次都會跑。

import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const SELF = 'scripts/check-private.ts';
const RULES: [name: string, pattern: RegExp, only?: RegExp][] = [
  ['像是密鑰或權杖', /(?:gh[pousr]_|github_pat_|sk-|xox[abp]-|AKIA|AIza)[\w-]{16,}|-----BEGIN [A-Z ]*PRIVATE KEY/],
  ['寫死的密鑰欄位', /(?:api[_-]?key|api[_-]?token|secret|password)["']?\s*[:=]\s*["'][^"'<]{8,}["']/i],
  ['像是 Cloudflare 帳號編號', /\b[0-9a-f]{32}\b/],
  ['真實的 workers.dev 子網域', /https:\/\/[\w-]+\.[\w-]+\.workers\.dev/],
  ['信箱', /[\w.+-]+@(?!example\.)[\w-]+\.(?:com|net|org|tw|io)\b/],
  ['行銷用語', /賦能|一站式|無縫|智慧化|次世代|打造/],
  ['表情符號', /\p{Extended_Pictographic}/u, /\.(ts|css|html|md|svg)$/],
  ['沒收乾淨的程式', /\bTODO\b|\bFIXME\b|console\.log|debugger/, /\.(ts|html)$/],
];

const files = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], { encoding: 'utf8' })
  .split('\n')
  .filter((file) => file && file !== SELF && file !== 'bun.lock');

const problems: string[] = [];
for (const file of files) {
  const lines = readFileSync(file, 'utf8').split('\n');
  for (const [name, pattern, only] of RULES) {
    if (only && !only.test(file)) continue;
    lines.forEach((line, i) => {
      if (pattern.test(line)) problems.push(`${file}:${i + 1} ${name}`);
    });
  }
}

if (problems.length) {
  console.error(problems.join('\n'));
  process.exit(1);
}
process.stdout.write(`檢查了 ${files.length} 個檔案，沒有發現問題\n`);
