# 製造業問數據助理（作品集 Demo）

用一句話問工廠的數字。同一個問題，廠長、財務、業務各只看得到自己權限內的部分，每個數字都能打開來源、公式和查詢紀錄。

工廠、客戶、產品和所有數字都是虛構的。這不是任何公司的系統，也不是替客戶做的案子。

[English summary](#english-summary) 在最後面。

## 先看什麼

1. 打開首頁「工廠總覽」，身分是「二廠廠長」。3D 廠區裡只有二廠有產線：堆得越高做得越多，燈號是和前六個月平均比。點亮紅燈的那條，看它的走勢。
2. 按「問這題，看來源和公式」，或自己問一題。圖和表格是同一個數字；按「看依據」，看它用了哪張表的哪幾列、怎麼算、等同的 SQL。
3. 在最上方把身分換成「財務」，同一頁多了另外兩座廠、出貨金額和毛利率。
4. 換成「資料管理員」，到「權限設定」改一格，再換回廠長看結果。每次修改和每次查詢都留在「查詢紀錄」。

## 哪些是真的，哪些是模擬的

| 項目                   | 這個 Demo                                                                                                                 |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| 讀題                   | 接了 Worker 就真的呼叫 Cloudflare Workers AI；沒接、超過額度或回覆不合格時，改用規則模擬。答案上方一定寫明是哪一種        |
| 數字、權限、來源、紀錄 | 真的計算，在瀏覽器裡跑。模型碰不到                                                                                        |
| 資料                   | 程式用固定種子產生                                                                                                        |
| 登入                   | 沒有，直接切換身分                                                                                                        |
| 安全                   | 整包資料都在瀏覽器裡，所以權限只是示範規則，不能當安全機制。見 [ADR 3](docs/adr/0003-permissions-applied-when-reading.md) |

## 在自己的電腦跑

需要 [Bun](https://bun.sh) 1.4 以上。

```sh
bun install
bun run dev          # 開發伺服器
bun run check        # 型別、格式、單元測試、密鑰與用語檢查
bun run build        # 產出 dist/
bun run test:e2e     # 瀏覽器測試，本機要先裝 Chrome
```

## 資料怎麼流

```
問題 ─→ 讀題（Worker＋Workers AI，或規則）─→ 結構化查詢 ─→ 檢查 ─→ 依身分讀資料 ─→ 套指標公式 ─→ 畫面與紀錄
```

| 要改什麼                                 | 看這裡                                |
| ---------------------------------------- | ------------------------------------- |
| 指標的名稱、別名，讀題用的詞彙，資料期間 | `src/shared/vocab.ts`                 |
| 指標怎麼算、誰負責、別的算法、等同的 SQL | `src/domain/metrics.ts`               |
| 身分、範圍、預設權限                     | `src/domain/access.ts`                |
| 資料表和欄位，每個欄位屬於哪一種資料類別 | `src/data/model.ts`                   |
| 虛構資料怎麼產生                         | `src/data/factory.ts`                 |
| 燈號的門檻、總覽要給圖和 3D 的資料       | `src/domain/factory-view.ts`          |
| 圖表（自己畫的 SVG，沒有圖表套件）       | `src/charts/`                         |
| 3D 廠區，以及它的平面圖替代畫面          | `src/scene/`                          |
| 規則讀題                                 | `src/domain/reader-rules.ts`          |
| 給模型的指示                             | `worker/src/prompt.ts`                |
| Worker 的來源、長度限制和檢查順序        | `worker/src/handle.ts`                |
| 每分鐘和每天的次數上限                   | `worker/wrangler.jsonc`               |
| 換模型                                   | `src/shared/reader-api.ts` 的 `MODEL` |

新增一個指標：在 `vocab.ts` 加代號和說法，在 `metrics.ts` 加定義。型別檢查會提醒漏了哪裡，測試會拿 SQLite 比對公式和 SQL。

## 部署網站

推到 `main` 之後，GitHub Actions 會跑完全部檢查再部署到 GitHub Pages。第一次要手動做兩件事：

1. repo 要是公開的。私人 repo 只跑檢查，不部署。
2. Settings → Pages → Build and deployment → Source 選 **GitHub Actions**，然後到 Actions 重跑一次。

`5ad0a67` 是只有表格的最後一版，圖表和 3D 是後來七個 commit 加上的。要退回只有表格的畫面，執行下面這行再推到 `main`。AI 讀題等其他修改會保留，說明文件有衝突時留新版：

```sh
git revert --no-edit -X ours 5850cd7 944f7fe 693b5d5 cd360a1 dea5328 707528b 219c688
```

之後如果又改了圖表或 3D，把那些 commit 編號加在最前面，新的在前。

## 接上 Cloudflare Workers AI（選用）

線上的網站已經接上，用的是 Workers Free 方案。不接也能用，讀題固定用規則模擬。自己要接的話，有兩種做法。

**從 Cloudflare 後台接 GitHub（線上網站用這種）**：Workers & Pages → Create → 匯入這個 repo，名稱填 `mfg-data-qa-reader`，部署指令填 `npx wrangler deploy --config worker/wrangler.jsonc`。之後每次推到 `main`，Cloudflare 都會自己重新部署 Worker，不等 GitHub Actions 的檢查結果。

**從自己的電腦部署**：登入多個 Cloudflare 帳號時，wrangler 會問要部署到哪一個。

```sh
npx wrangler@4 login
npx wrangler@4 deploy --config worker/wrangler.jsonc
```

部署完會有一個 Worker 的網址。先確認它活著（不會呼叫模型）：

```sh
curl https://<Worker 網址>/health
```

再把網址交給網站：repo 的 Settings → Secrets and variables → Actions → **Variables** 分頁 → New repository variable，名稱 `READER_URL`，值是 `https://<Worker 網址>`，最後到 Actions 重跑一次部署。這個網址是公開的，不是密鑰。

要注意的事：

- 網站不在 `https://tboydar.github.io` 的話，先改 `worker/wrangler.jsonc` 的 `ALLOWED_ORIGINS`，不然會被擋。
- 全站每天最多 100 題（`worker/wrangler.jsonc` 的 `DAILY_READS`），用完就改用規則，台灣時間早上 8 點重新計算。估計最多用 3,600 neurons，在每天免費的 10,000 以內。估法和限制見 [ADR 5](docs/adr/0005-worker-limits-and-cost.md)。
- 要馬上停掉 AI：在 Cloudflare 後台把 Worker 的 `DAILY_READS` 改成 0，畫面就改用規則。下次部署（包括推到 `main`）會還原成設定檔的數字，要長期停用請改設定檔。
- 要整個移除：刪除 `READER_URL` 變數並重跑部署；Worker 用 `npx wrangler@4 delete --config worker/wrangler.jsonc` 移除。
- 一陣子沒人問的話，模型要先啟動，第一題可能要等半分鐘；頁面最多等 45 秒，超過就改用規則。
- 自動測試用的是假的模型回覆，所以測得到限制、退回和畫面，測不到模型讀得準不準。接上之後請自己問幾題，對一下畫面上「讀到的條件」。

## 測試蓋到哪裡

- 單元測試：資料每次產生都相同、權限遮蔽、九個指標和 SQLite 的結果一致、讀題規則、Worker 的每一種拒絕和錯誤。
- 圖表和 3D：圖上每一點等於表格那一格；權限外和遮蔽的數字不會送進圖和 3D；燈號門檻；不支援 WebGL 時換成平面圖；提示框在捲動時跟著那一點走。
- 頁面測試：四種身分打開八個頁面；同一個數字在問數據、月報表、指標口徑一致；預設身分走得完主要流程；問題裡的 HTML 只當文字。
- 瀏覽器測試：電腦（1280）和手機（390）兩種寬度，檢查版面不會左右捲、無障礙規則、鍵盤操作、AI 成功與失敗的畫面。
- Worker 打包：每次部署前先用 `bun run worker:dry-run` 試打包，不需要登入。

## 設計決定

1. [AI 只讀題，不碰數字](docs/adr/0001-ai-only-reads-the-question.md)
2. [AI 讀不成就改用規則，而且寫在畫面上](docs/adr/0002-rules-fallback-shown-on-screen.md)
3. [權限在讀資料時執行](docs/adr/0003-permissions-applied-when-reading.md)
4. [每個指標只有一個定義](docs/adr/0004-one-definition-per-metric.md)
5. [讀題 Worker 的限制和費用](docs/adr/0005-worker-limits-and-cost.md)
6. [靜態網站、固定種子的資料、不用框架](docs/adr/0006-static-site-fixed-data.md)
7. [圖表和 3D 用同一份答案，3D 只在總覽載入](docs/adr/0007-charts-and-3d.md)

## 已知的限制

- 只能問九個指標，一次一段期間，只能用廠別篩選。
- 不解釋原因，也不預測。
- 狀態存在各自的瀏覽器，不會同步。
- `index.html` 設了 `noindex`，搜尋引擎找不到。想被搜尋到就拿掉那一行。

## English summary

A portfolio demo of a natural-language data assistant for manufacturers. Plant manager, finance and sales ask the same question and each gets only the figures their role allows. Every figure opens to its source rows, formula, equivalent SQL and query log.

The language model only turns the question into a structured query (metric, period, plant). Figures, permissions and lineage are computed by code. The model runs behind an optional Cloudflare Worker; without it, a rule-based reader takes over and the page says so. All companies, people and numbers are fictional. Static site, TypeScript, no front-end framework.

Run it with `bun install && bun run dev`. MIT licence.

個人作品集，與任何公司無關。
