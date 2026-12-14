# PULSE v2 驗證紀錄

驗證日期：2026-12-14（Asia/Taipei）。Windows、Node.js 26.13.1、npm 11.20.0。

| 項目                                           | 結果                                                         |
| ---------------------------------------------- | ------------------------------------------------------------ |
| 新目錄                                         | C:\Users\mis\www\pulse-observatory                           |
| 原始日誌搬移                                   | 20,000 筆，搬移前後完整資料 SHA-256 一致                     |
| ESLint / 前後端 strict TypeScript / Vite build | 通過                                                         |
| 單元、API、元件、遷移及搜尋 adapter            | 25 項通過，亦已在新目錄重跑                                  |
| 開發版 Chromium E2E                            | 6 項通過                                                     |
| 新目錄正式版 Chromium E2E                      | 6 項通過                                                     |
| API Swagger 文件頁                             | 正式版可載入，額外驗證通過                                   |
| 響應式介面                                     | 390px 手機（觸碰）、768px 平板、1440px 桌面                  |
| 100,000 筆 SQL 查詢量測                        | 已完成，原始結果見 performance-100000.json                   |
| PostgreSQL / Elasticsearch 真實整合            | 本機未安裝 Docker，尚未執行                                  |
| Docker Compose                                 | 已提供 API、worker、migrate、seed、PG、ES 設定；尚未實機執行 |
| GitHub Actions                                 | 已配置服務整合及 E2E，尚未上傳 GitHub 執行                   |

單元與 API 覆蓋：伺服器指派角色、密碼雜湊、cookie、Origin、未登入與過期 session、複合游標、搜尋與聚合一致、常用搜尋 CRUD 與擁有者、篩選匯出、重新登入下載、另一位管理員無法下載別人的檔案、兩個 worker 取件、租約恢復、三次重試上限、管理稽核、request ID、遷移保留舊表及可重跑。

元件測試覆蓋登入欄位、未提供角色選擇、圖表空狀態與圖例全部關閉。搜尋 adapter 使用模擬 HTTP server 驗證 SQL fallback、bulk 批次、alias 切換及游標後完整聚合總數，不能替代真實 Elasticsearch 驗證。

E2E 覆蓋登入、圖表 Tooltip／圖例／長條／鍵盤／觸碰、篩選、分頁、trace 側邊詳情、背景匯出下載、viewer 限制、常用搜尋 CRUD、網址還原、API JSON 及 Swagger 頁面。修正了 .data 目錄匯出檔案遭靜態檔案規則阻擋的問題，API 測試現在使用隱藏資料目錄回歸驗證。

## 效能紀錄的範圍

100,000 筆測試使用獨立 SQLite 資料庫，單程序、單併發，每種情境 30 次。應用快取清除後 p95 約 134.10ms；熱快取 p95 約 0.38ms。這不是 HTTP RPS、瀏覽器 FPS 或 PostgreSQL / Elasticsearch 成績；OS / DB cache 未清空，數字只代表該次環境。

未執行百萬筆量測、真實 agent、即時串流、告警通知、雲端或多租戶部署。真實服務測試缺少 TEST_DATABASE_URL / TEST_ELASTICSEARCH_URL 時會明確失敗，不以 SKIP 通過。

## 頭像選單與帳號設定更新

系統資訊側欄改為資訊圖示。右上頭像選單支援帳號設定、登出、方向鍵、Escape、外部點擊與手機版。帳號設定可更新顯示名稱及登入電子郵件；角色不可自行變更。電子郵件變更需目前密碼，撤銷其他 session，並保留稽核。新增七項帳號 API 測試後共 32 項通過；既有六項 E2E 與新增帳號選單 E2E 均已驗證通過。手機設定視窗寬度問題已修正，儲存按鈕可在 390px 畫面正常操作。
