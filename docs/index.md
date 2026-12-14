---
title: PULSE Observatory
---

# PULSE Observatory

PULSE 是一套系統監控與日誌分析作品。它把事件數量、錯誤率和延遲放在同一個儀表板，讓你從服務異常追查到個別日誌與 trace。

## 功能

- 依服務、區域、等級與關鍵字篩選日誌，並透過網址分享查詢條件。
- 用互動圖表查看事件量、錯誤率與延遲，從日誌開啟 trace 詳情。
- 儲存常用搜尋、建立 CSV 匯出任務，並使用帳號權限與稽核紀錄管理操作。

前端使用 React 與 TypeScript，後端使用 Express、PostgreSQL 或 SQLite，並支援 Elasticsearch 和獨立背景 worker。

這是作品介紹頁。若要操作儀表板，請依 GitHub README 啟動應用程式與後端服務。

- [原始碼與啟動方式](https://github.com/akira0414/pulse-observatory#readme)
- [架構與實作說明](INTERVIEW.html)
- [API 文件](API.html)
- [圖表操作](CHARTS.html)
