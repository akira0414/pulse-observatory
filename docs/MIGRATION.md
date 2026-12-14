# 搬移與 v2 升級

來源：C:\Users\mis\Documents\Codex\2026-12-14\new-chat\outputs\pulse-observatory

目的地：C:\Users\mis\www\pulse-observatory

搬移前已停止舊服務，執行 SQLite WAL checkpoint，並備份完整資料庫為 outputs/PULSE-before-upgrade.sqlite。原始 20,000 筆 logs 保留；整個專案資料目錄隨專案搬移，沒有修改 www 下的其他網站。

v2 遷移由 schema_migrations 記錄版本。既有 logs 保留並增加索引；新增 users、sessions_v2、jobs_v2、saved_searches、audit_events。舊 sessions / jobs 原表保留，供備份查閱，但不授權新版登入或派發給新帳號。

新版帳號由 npm run setup 建立，密碼在本機 .env。重新執行不會重設既有帳號。DATA_DIR 可指定絕對資料目錄，預設以程式所在位置計算，不依賴終端工作目錄。

PostgreSQL 匯入可設定 LEGACY_SQLITE_PATH 與 DATABASE_URL 後執行 npm run import:legacy；只讀取舊 SQLite 的 logs，按 ID 保留既有資料，不轉移舊 session 或任務擁有者。Compose 工具服務已串接這個流程。

匯出檔案在 .data/exports；Docker 模式為共用 volume。備份應包含資料庫、匯出檔案及本機 secrets，secrets 不應放進公開專案下載包。
