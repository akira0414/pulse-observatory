# 全端面試展示講稿

## 60 秒介紹

「我做了一個系統監控與日誌分析作品。前端使用 React / TypeScript，後端以 Express 提供 REST API，完整環境使用 PostgreSQL 與 Elasticsearch，本機另有 SQLite 模式。除了 Dashboard 與 trace 探索，也能保存搜尋條件、依篩選建立背景匯出，任務由獨立 worker 處理。效能方面採用事件時間與 ID 的複合游標、後端聚合及查詢快取；權限由伺服器指派。我用單元、API、元件、E2E 測試驗證行為，並附上實際量測紀錄。」

## 架構

```mermaid
flowchart LR
  UI[React / TanStack Query] -->|same-origin REST| API[Express / TypeScript]
  API --> AUTH[Accounts / Sessions / Roles]
  API --> EXP[Consistent Explore Service]
  EXP --> SQL[(PostgreSQL / SQLite demo)]
  EXP --> ES[(Elasticsearch alias)]
  API --> JOB[(Database job queue)]
  JOB --> WORK[Standalone leased worker]
  WORK --> FILE[Shared CSV storage]
  WORK --> ES
```

## 五分鐘展示

1. 登入並切換時間、服務、區域與 ERROR，說明 KPI 及單位。資料固定、不是即時監控。
2. 操作圖表提示框／圖例，保存搜尋並重新整理網址，展示可恢復的畫面狀態。
3. 打開側邊詳情、搜尋相同 trace。日誌按事件時間＋ID 排序，每頁只載入 25 筆。
4. 建立篩選匯出並查看任務進度，重新登入後下載；說明 API 202 與背景 worker 的界線。
5. 使用 viewer 帳號，展示無法建立任務與查看稽核；再開啟 Swagger 及驗證紀錄。

## 必須能解釋的取捨

- 同一 explore 回應的日誌和聚合採同一引擎，搜尋失敗時一起回退，避免前端數字對不起來。
- 日期＋唯一 ID 游標處理相同時間事件；不像深 OFFSET 每次跳過大量前置資料。
- 圖表最多 90 點，日誌每頁 25 列，因此先減少傳輸和 DOM，不為列技能硬加虛擬列表。
- SQL 聚合快取是 process 內 15 秒快取，沒有宣稱跨節點 Redis；圖表及文字搜尋統計共用條件。
- worker 以租約和 heartbeat 管理領取；PostgreSQL 使用 SKIP LOCKED，重試最多三次。CSV 是可重做、以任務 ID 命名的操作。這仍是面試等級設計，不是 exactly-once 分散式系統。
- Elasticsearch 用版本索引及 alias 切換；重啟後檢查真實 alias，不依靠記憶體旗標。尚未實作 CDC 或即時資料攝取。
- 密碼使用 scrypt + salt；cookie 保存隨機 session，DB 保存雜湊。角色來自 users table，不能由登入請求選擇。

## 如何描述效能

請使用 performance-100000.json 中的環境、筆數與 p50/p95/p99。這是單程序、單併發、SQL 探索查詢的測量；冷快取只清除應用快取，並未清空 OS / DB cache。不得稱作 HTTP RPS、瀏覽器 FPS 或 PostgreSQL 上線成績。

真正的 PostgreSQL / Elasticsearch 整合在 CI 設有測試，本次本機沒有 Docker，尚未執行。面試時應說清楚目前已驗證的 SQLite、瀏覽器行為與未驗證的服務環境。
