# PULSE v2 — 系統監控與日誌分析面試作品

> **[開啟線上儀表板 →](https://pulse-observatory-c9xx.onrender.com/)** · [GitHub Pages 展示頁](https://akira0414.github.io/pulse-observatory/)
>
> 使用展示頁上的共用檢視者帳密登入，在「搜尋日誌」輸入 `timeout` 即可試用。線上版使用 SQLite 模擬日誌。Render 免費服務閒置後會休眠，重啟後會重新載入示範資料。

React / TypeScript、Express REST API、PostgreSQL / SQLite、Elasticsearch、獨立背景 worker。保留 Vuexy 風格與自製互動 SVG 圖表，加入個別帳號、常用搜尋 CRUD、分享網址、trace 詳情、篩選匯出及稽核。

## 功能特色

- 從儀表板查看事件量、延遲、錯誤率與服務分佈。
- 依服務、區域、日誌等級和關鍵字篩選，並透過網址分享查詢條件。
- 查看 trace 詳情、儲存常用搜尋，並透過背景任務產生 CSV。
- 以管理員和檢視者角色區分操作權限，管理員可查看稽核紀錄。

## 本機啟動

需要 Node.js 24+。專案位置：

    C:\Users\mis\www\pulse-observatory

    npm ci
    npm run setup
    npm run dev

開啟 http://127.0.0.1:5173 。setup 產生本機 .env 與兩個帳號：管理員 admin@example.test、檢視者 viewer@example.test；密碼分別在 .env 的 ADMIN_PASSWORD、VIEWER_PASSWORD。每次重新執行 setup 都保留既有帳號與日誌，不會重設密碼。修改 .env 不會改掉已存在帳號的密碼。

dev 同時啟動 API、獨立 worker 與 Vite。本機預設 SQLite，SQL 基本搜尋可直接操作。資料基準固定為 2026-12-30 UTC，並非即時監控。

正式打包版本：

    npm run build
    $env:APP_ORIGIN='http://127.0.0.1:3001'
    npm start

另一個終端執行 npm run worker，網站位於 http://127.0.0.1:3001 。僅啟動 API 不會執行任務；這是獨立 worker 的預期設計。所有 npm 啟動命令會讀入 .env，外部環境變數優先。

## PostgreSQL + Elasticsearch 完整展示

先安裝並啟動 Docker Desktop，再執行：

    npm run setup
    npm run docker:up

開啟 http://127.0.0.1:3001 。Compose 啟動遷移、API、worker、PostgreSQL、Elasticsearch；工具服務會先匯入本機 SQLite 日誌、再補齊帳號和種子資料，最後建立一次索引任務。可以在背景任務查看進度。重跑不會覆寫既有帳號／日誌。

只有網站連接埠綁定本機 127.0.0.1；資料庫和 Elasticsearch 不公開 host port。匯出檔案由 API 與 worker 共用 Docker volume。資料庫密碼由 setup 產生的 .env 提供。

本次環境未安裝 Docker，這套 Compose 及真實服務測試尚未在本機執行；不能把 SQLite 測試結果解讀成 PostgreSQL / ES 已驗證。

## 操作路線

1. 使用管理員登入，看事件量、平均延遲、錯誤比例與服務分佈。
2. 篩選 ERROR、服務及區域，搜尋 timeout；網址同步保存條件，重新整理可還原。
3. 在「常用搜尋」新增／命名／套用／刪除自己的搜尋條件。
4. 移動滑鼠、手機觸碰或鍵盤選日期；切換圖例、折線／長條及延遲模式。
5. 打開 trace 側邊詳情，複製 trace ID 或搜尋同一 trace。
6. 建立匯出，到背景任務查看進度；重新登入仍可下載自己的任務。
7. 切換檢視者帳號，展示 UI 與 API 權限；系統資訊頁可開啟 API 文件，管理員也能查看稽核。

## 品質與效能

    npm run check
    npm run format:check
    npx playwright install chromium
    npm run test:e2e
    npm run benchmark

E2E 自動啟動本機開發環境；先執行 setup 產生帳號。若要測已啟動的正式版，設定 PULSE_BASE_URL=http://127.0.0.1:3001。桌面、768px 平板與 390px 手機皆有驗證。

benchmark 預設建立獨立的 100,000 筆 SQLite 資料庫，量測 30 次冷／熱應用快取查詢與執行計畫。結果在 work/benchmark；這不是 HTTP 壓測，也不是 PostgreSQL 成績。BENCH_COUNT 可選 10000、100000、1000000；BENCH_DATABASE_URL 僅能指向可拋棄的測試資料庫。

真實服務整合需設定 TEST_DATABASE_URL、TEST_ELASTICSEARCH_URL，然後執行 npm run test:services。未設定會明確失敗，不以 SKIP 通過。GitHub Actions 已配置專用 PostgreSQL / Elasticsearch services，但尚未在遠端執行。

## 技術取捨

- React、Vue、Angular 擇一；PostgreSQL、MySQL 擇一。本作品選 React 與 PostgreSQL。
- 前後端 strict TypeScript、Zod 輸入驗證、OpenAPI。TanStack Query 管理查詢與快取；翻頁不重新要求未變更的聚合。
- 複合游標按事件時間及 ID 排序，每頁 25 筆；圖表由後端聚合，最多 90 個每日點。未增加不必要的虛擬列表。
- /api/explore 同一回應的日誌與聚合使用同一引擎；ES 故障時一起回退 SQL。文字搜尋採不分大小寫的字面子字串，特殊字元不當作使用者查詢語法。
- PostgreSQL 連線池、索引與遷移；SQL 聚合快取 15 秒、最多 100 組。資料集唯讀，執行 seed／import 後應重啟 API 清除快取，再重建 ES 索引。
- 背景任務使用資料庫佇列、獨立 worker、租約／heartbeat、最多三次執行、分批 CSV、使用者歸屬。SQLite 模式僅建議單一 worker；PostgreSQL 使用 SKIP LOCKED 取任務。
- 新 ES 索引分批建立，完成後切換 alias；API 重啟可重新發現 alias。舊索引保留供診斷，需要由維運者安排保留政策。
- HttpOnly / SameSite session、非同步 scrypt、伺服器指派角色、Origin 檢查、限流、參數化 SQL、CSV 公式保護及管理操作稽核。

## 範圍與文件

這是單一組織、固定模擬資料的全端面試作品，尚未串接真實 log agent、即時串流、告警通知、OIDC 或多租戶。不是正式對外上線版本；未宣稱百萬筆毫秒搜尋或吞吐保證。

- [API 文件](docs/API.md) / [互動文件](http://127.0.0.1:3001/api/docs)
- [架構與面試講稿](docs/INTERVIEW.md)
- [驗證紀錄](docs/VALIDATION.md)
- [圖表操作](docs/CHARTS.md)
- [搬移與資料升級](docs/MIGRATION.md)
- [效能原始紀錄](docs/performance-100000.json)

Vuexy 風格為本專案自製樣式，沒有包含付費模板來源或素材。

右上角頭像可開啟「帳號設定／登出」選單，支援方向鍵、Escape 與點擊外部關閉。帳號設定可儲存顯示名稱及登入電子郵件；電子郵件變更需目前密碼確認。
