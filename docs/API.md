# PULSE v2 REST API

同源 /api，登入使用 HttpOnly、SameSite=Strict cookie。寫入請求的 Origin 必須符合 APP_ORIGIN；瀏覽器會自動提供，命令列測試需自行設定。

| 方法與路徑                 | 權限           | 用途                                                                        |
| -------------------------- | -------------- | --------------------------------------------------------------------------- |
| PATCH /account             | 本人           | 更新顯示名稱與電子郵件；變更電子郵件需目前密碼                              |
| GET /health                | 公開           | 資料來源與健康狀態                                                          |
| POST /session              | 公開           | email、password 登入；不接受 role                                           |
| GET /session               | 登入           | user、role                                                                  |
| DELETE /session            | 登入           | 撤銷目前 session                                                            |
| GET /explore               | 登入           | items、nextCursor、summary、trend、services、engine、generatedAt、requestId |
| GET /logs/:id              | 登入           | 日誌詳情                                                                    |
| GET /facets                | 登入           | 可用服務與區域                                                              |
| GET /saved-searches        | 登入           | 自己的常用搜尋                                                              |
| POST /saved-searches       | 登入           | name、filters 建立搜尋                                                      |
| PATCH /saved-searches/:id  | 擁有者         | name 重新命名                                                               |
| DELETE /saved-searches/:id | 擁有者         | 刪除搜尋                                                                    |
| GET /jobs                  | 登入           | 自己最近 20 個任務                                                          |
| POST /jobs                 | 管理員         | type=export 或 reindex；filters 為建立時快照                                |
| GET /jobs/:id/download     | 管理員且擁有者 | 完成的 CSV                                                                  |
| GET /system                | 登入           | 資料來源、請求計數與快取                                                    |
| GET /audit                 | 管理員         | 最近 50 筆管理紀錄                                                          |
| GET /openapi、/docs        | 公開           | OpenAPI JSON / Swagger UI                                                   |

explore query：q 最多 100 字、level=all/info/warn/error、days=7/30/90、service、region、trace 精確篩選、limit=1–100（預設 25）、cursor 為不透明字串。includeSummary=false 僅回傳該頁；首次載入或引擎切換時應取得完整聚合。Dashboard 計算完整篩選結果，不隨游標縮小。

文字搜尋將百分比、星號等視為一般字元。SQL 以 LOWER / LIKE 與跳脫實作；ES 使用 wildcard field / keyword 與跳脫，適用本作品的機器日誌、服務與 trace。跨語系字元的大小寫摺疊仍需額外相容測試。ES 服務數使用 cardinality 聚合，高基數情境為近似值；目前八個服務的示範可直接比對。

任務包含 status、progress=0–100、processed、attempts。queued → running → completed；失敗以退避重新排隊，最多三次，最後 failed。租約過期可重新取件。匯出僅以原帳號下載，重新登入不會改變擁有者。session 有效期一小時。

錯誤格式：error（顯示說明）、code（程式用代碼）、requestId（追查編號）；標頭 X-Request-ID 與內容一致。使用 400、401、403、404、409、410、429、500。未知 API 不回傳 SPA HTML。

一般 API 每 IP 每分鐘 240 次；登入每分鐘 10 次，限制在各 API process 記憶體中。反向代理與多節點部署需另行設計共享限流及 trust proxy。

相容讀取路由 /logs、/dashboard 保留，但新 UI 統一使用 /explore。v1 自選角色登入不再支援，舊 session 不再授權；請使用新的帳號登入。

帳號設定以 name、email 更新自己的資料，不接受 role 或其他使用者 ID。變更電子郵件需要 currentPassword；重複電子郵件回傳 409。成功變更電子郵件後保留目前 session，撤銷該帳號其他 session，並留下不包含密碼的稽核紀錄。
