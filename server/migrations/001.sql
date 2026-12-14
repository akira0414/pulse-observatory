CREATE TABLE IF NOT EXISTS logs (
 id INTEGER PRIMARY KEY, service TEXT NOT NULL, trace_id TEXT NOT NULL,
 message TEXT NOT NULL, region TEXT NOT NULL, latency INTEGER NOT NULL CHECK(latency>=0),
 level TEXT NOT NULL CHECK(level IN ('info','warn','error')), created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS logs_date ON logs(created_at DESC,id DESC);
CREATE INDEX IF NOT EXISTS logs_level_date ON logs(level,created_at DESC,id DESC);
CREATE INDEX IF NOT EXISTS logs_service_date ON logs(service,created_at DESC,id DESC);
CREATE TABLE IF NOT EXISTS users (
 id TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL, name TEXT NOT NULL,
 role TEXT NOT NULL CHECK(role IN ('admin','viewer')), password_hash TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions_v2 (
 token TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), expires BIGINT NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_v2_expiry ON sessions_v2(expires);
CREATE TABLE IF NOT EXISTS jobs_v2 (
 id TEXT PRIMARY KEY, owner_id TEXT NOT NULL REFERENCES users(id), type TEXT NOT NULL,
 status TEXT NOT NULL CHECK(status IN ('queued','running','completed','failed')),
 filters TEXT NOT NULL, result TEXT, error TEXT,
 progress INTEGER NOT NULL DEFAULT 0, processed INTEGER NOT NULL DEFAULT 0,
 attempts INTEGER NOT NULL DEFAULT 0, next_attempt BIGINT NOT NULL DEFAULT 0,
 lease_until BIGINT NOT NULL DEFAULT 0, lease_token TEXT,
 created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS jobs_v2_queue ON jobs_v2(status,next_attempt,created_at);
CREATE INDEX IF NOT EXISTS jobs_v2_owner ON jobs_v2(owner_id,created_at DESC);
CREATE TABLE IF NOT EXISTS saved_searches (
 id TEXT PRIMARY KEY, owner_id TEXT NOT NULL REFERENCES users(id), name TEXT NOT NULL,
 filters TEXT NOT NULL, created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS audit_events (
 id TEXT PRIMARY KEY, user_id TEXT NOT NULL, action TEXT NOT NULL, resource TEXT NOT NULL,
 created_at TEXT NOT NULL
);
