---
title: PULSE Observatory
---

# PULSE Observatory

PULSE 是一套系統監控與日誌分析作品。它把事件數量、錯誤率和延遲放在同一個儀表板，讓你從服務異常追查到個別日誌與 trace。

## 線上試用

**[開啟線上儀表板 →](https://pulse-observatory-c9xx.onrender.com/)**

| 示範檢視者 | 登入資料 |
| --- | --- |
| 電子郵件 | `viewer@example.test` |
| 密碼 | `PulseDemo-2026` |

登入後，可在「搜尋日誌」輸入 `timeout`，查看符合的事件與 trace 詳情。資料為模擬日誌。Render 免費服務閒置後會休眠，首次開啟可能需要約一分鐘。

## 功能

- 依服務、區域、等級與關鍵字篩選日誌，並透過網址分享查詢條件。
- 用互動圖表查看事件量、錯誤率與延遲，從日誌開啟 trace 詳情。
- 儲存常用搜尋、建立 CSV 匯出任務，並使用帳號權限與稽核紀錄管理操作。

前端使用 React 與 TypeScript，後端使用 Express、PostgreSQL 或 SQLite，並支援 Elasticsearch 和獨立背景 worker。線上展示使用 SQLite。

- [原始碼與本機啟動方式](https://github.com/akira0414/pulse-observatory#readme)
- [架構與實作說明](INTERVIEW.html)
- [API 文件](API.html)
- [圖表操作](CHARTS.html)
