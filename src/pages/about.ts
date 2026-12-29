import { href } from '../core/router.ts';
import { clock } from '../core/store.ts';
import { readerUrl } from '../domain/reader.ts';
import { MODEL } from '../shared/reader-api.ts';
import { html } from '../ui/dom.ts';
import type { Page } from './page.ts';

const REPO = 'https://github.com/tboydar/mfg-data-qa-hub';

export const aboutPage: Page = {
  path: '/about',
  title: '關於',
  render: () => {
    const hasAi = readerUrl() !== null;
    return html`
      <h1 tabindex="-1">關於這個 Demo</h1>
      <p class="lead">個人作品集。工廠、客戶、產品和所有數字都是虛構的，不是任何公司的系統，也不是替客戶做的案子。</p>

      <h2>它在示範什麼</h2>
      <table class="grid stack" id="questions">
        <caption class="sr-only">四個問題和對應的頁面</caption>
        <thead><tr><th scope="col">讓公司的人用一句話問數字之前，要先答得出來</th><th scope="col">這個 Demo 的做法</th><th scope="col">在哪裡看</th></tr></thead>
        <tbody>
          <tr><th scope="row">同一個指標，每個地方算的都一樣嗎？</th><td data-label="做法">每個指標只有一個定義，問數據和月報表呼叫同一段程式</td><td data-label="在哪裡看"><a href="${href('/metrics')}">指標口徑</a>、<a href="${href('/report')}">月報表</a></td></tr>
          <tr><th scope="row">不該看的人，是真的拿不到嗎？</th><td data-label="做法">讀資料的時候就依欄位和範圍篩掉，後面的計算和畫面都拿不到</td><td data-label="在哪裡看"><a href="${href('/access')}">權限設定</a>、<a href="${href('/sources')}">資料來源</a></td></tr>
          <tr><th scope="row">看圖的人，看到的是同一個數字嗎？</th><td data-label="做法">圖表和 3D 廠區呼叫同一段計算，也走同一套權限。看不到的數字不會送進圖裡，只留下位置和原因</td><td data-label="在哪裡看"><a href="${href('/overview')}">工廠總覽</a></td></tr>
          <tr><th scope="row">AI 給的答案，追得回去嗎？</th><td data-label="做法">AI 只把問題轉成條件，不碰數字。每個答案都有來源、公式、SQL 和紀錄</td><td data-label="在哪裡看"><a href="${href('/ask')}">問數據</a>、<a href="${href('/log')}">查詢紀錄</a></td></tr>
        </tbody>
      </table>

      <h2>哪些是真的，哪些是模擬的</h2>
      <table class="grid stack" id="real-or-not">
        <caption class="sr-only">真的和模擬的部分</caption>
        <thead><tr><th scope="col">項目</th><th scope="col">這個 Demo</th><th scope="col">換成正式系統要做的事</th></tr></thead>
        <tbody>
          <tr><th scope="row">讀題</th><td data-label="這個 Demo">${hasAi ? `真的會呼叫 Cloudflare Workers AI（${MODEL}）。連不上、超過額度或回覆不合格時，改用規則模擬，並在答案上方寫明` : '規則模擬。程式已經寫好接 Cloudflare Workers AI 的部分，但這個網站沒有接上'}</td><td data-label="正式系統">換成公司核准的模型，補上評測題庫</td></tr>
          <tr><th scope="row">數字計算</th><td data-label="這個 Demo">真的計算，在你的瀏覽器裡跑</td><td data-label="正式系統">移到伺服器或資料倉儲</td></tr>
          <tr><th scope="row">3D 廠區</th><td data-label="這個 Demo">three.js 即時畫的示意圖。堆高和燈號依資料計算，廠房的位置和大小是示意</td><td data-label="正式系統">換成真的廠區配置，接設備訊號</td></tr>
          <tr><th scope="row">資料</th><td data-label="這個 Demo">程式用固定種子產生，每次都一樣</td><td data-label="正式系統">接 ERP、MES、QMS</td></tr>
          <tr><th scope="row">權限</th><td data-label="這個 Demo">規則是真的，但整包資料都在瀏覽器裡，懂技術的人拿得到，所以不能當作安全機制</td><td data-label="正式系統">放在伺服器和資料庫執行</td></tr>
          <tr><th scope="row">身分</th><td data-label="這個 Demo">最上方直接切換，沒有登入</td><td data-label="正式系統">接公司的單一登入</td></tr>
          <tr><th scope="row">紀錄</th><td data-label="這個 Demo">存在你自己的瀏覽器，別人看不到，按「恢復示範資料」會清掉</td><td data-label="正式系統">寫到只能新增、不能修改的地方</td></tr>
          <tr><th scope="row">時間</th><td data-label="這個 Demo">固定從 ${clock(0)} 開始，每個動作加一分鐘</td><td data-label="正式系統">用真實時間</td></tr>
        </tbody>
      </table>

      <h2>這個 Demo 不做的事</h2>
      <ul>
        <li>不解釋原因，也不預測。問「為什麼」時只給數字。</li>
        <li>一次只查一段期間，只能用廠別篩選。想看產品或客戶，用「各產品」「各客戶」拆開。</li>
        <li>${hasAi ? '選 AI 讀題時，問題文字會送到 Cloudflare。這支程式不儲存問題內容。身分、權限和資料不會送出去。' : '不會把任何東西送出你的瀏覽器。'}沒有追蹤碼。</li>
      </ul>

      <h2>作者與原始碼</h2>
      <p>作者 <a href="https://github.com/tboydar">tboydar</a>。原始碼與設計紀錄在 <a href="${REPO}">${REPO.replace('https://', '')}</a>，MIT 授權。</p>
      <p class="muted">建置版本 <code id="app-commit">${document.querySelector<HTMLMetaElement>('meta[name="app-commit"]')?.content || '本機'}</code></p>`;
  },
};
