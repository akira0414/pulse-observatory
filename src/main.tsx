import { Icon } from "./components";
import {
  Trend,
  Sparkline,
  CompositionStrip,
  ServiceDistribution,
} from "./charts";
import { number } from "./format";
import React, { useCallback, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  api,
  type Dashboard,
  type Log,
  type LogPage,
  type Job,
  type System,
  type User,
  type Filters,
} from "./api";
import "./style.css";
import "./theme.css";
import "./charts.css";
import "./professional.css";
import { QueryClientProvider, useQuery } from "@tanstack/react-query";
import { queryClient, useExplore, useJobs } from "./queries";
import { Login } from "./Login";
import { SavedSearches } from "./SavedSearches";
import { AuditPanel } from "./AuditPanel";
import { DetailDrawer } from "./DetailDrawer";
import { AccountMenu, initials } from "./AccountMenu";
import "./account.css";

const labels = { info: "INFO", warn: "WARN", error: "ERROR" };
function App() {
  const [role, setRole] = useState<string | null>(null);
  const [account, setAccount] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [tab, setTab] = useState(
    new URLSearchParams(location.search).get("tab") || "overview",
  );
  const [days, setDays] = useState(
    new URLSearchParams(location.search).get("days") || "90",
  );
  const [level, setLevel] = useState(
    new URLSearchParams(location.search).get("level") || "all",
  );
  const [input, setInput] = useState(
    new URLSearchParams(location.search).get("q") || "",
  );
  const [service, setService] = useState(
    new URLSearchParams(location.search).get("service") || "",
  );
  const [region, setRegion] = useState(
    new URLSearchParams(location.search).get("region") || "",
  );
  const [trace, setTrace] = useState(
    new URLSearchParams(location.search).get("trace") || "",
  );
  const [query, setQuery] = useState(
    new URLSearchParams(location.search).get("q") || "",
  );
  const [dashboard, setDashboard] = useState<Dashboard | null>(null);
  const [page, setPage] = useState<LogPage | null>(null);
  const [system, setSystem] = useState<System | null>(null);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState<Log | null>(null);
  const [cursor, setCursor] = useState<string | undefined>();
  const [history, setHistory] = useState<(string | undefined)[]>([]);
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    api<{ role: string; user: User }>("/session")
      .then((x) => {
        setRole(x.role);
        setAccount(x.user);
      })
      .catch(() => {})
      .finally(() => setAuthReady(true));
  }, []);
  useEffect(() => {
    const timer = setTimeout(() => {
      setQuery(input);
      setCursor(undefined);
      setHistory([]);
    }, 300);
    return () => clearTimeout(timer);
  }, [input]);
  const filters: Filters = { days, level, q: query, service, region, trace };
  const params = new URLSearchParams(filters).toString();
  const state = useExplore(params, cursor, Boolean(role), refresh);
  const jobQuery = useJobs(Boolean(role), tab);
  const facets = useQuery({
    queryKey: ["facets"],
    queryFn: () => api<{ services: string[]; regions: string[] }>("/facets"),
    enabled: Boolean(role),
  });
  useEffect(() => {
    setBusy(state.query.isFetching);
    if (state.query.error) setError(state.query.error.message);
    if (state.query.data) {
      setPage(state.query.data);
      setError("");
    } else setPage(null);
    if (state.dashboard?.summary) setDashboard(state.dashboard as Dashboard);
    else setDashboard(null);
    if (state.system) setSystem(state.system);
  }, [
    state.query.data,
    state.query.error,
    state.query.isFetching,
    state.dashboard,
    state.system,
  ]);
  useEffect(() => {
    if (jobQuery.data) setJobs(jobQuery.data);
  }, [jobQuery.data]);
  const loadJobs = useCallback(
    () => queryClient.invalidateQueries({ queryKey: ["jobs"] }),
    [],
  );
  useEffect(() => {
    if (!role) return;
    const search = new URLSearchParams({ ...filters, tab });
    window.history.replaceState(null, "", "?" + search.toString());
  }, [params, tab, role]);
  useEffect(() => {
    const expired = () => {
      setRole(null);
      setAccount(null);
      queryClient.clear();
    };
    window.addEventListener("pulse:session-expired", expired);
    return () => window.removeEventListener("pulse:session-expired", expired);
  }, []);
  const logout = useCallback(async () => {
    await api("/session", { method: "DELETE" });
    setRole(null);
    setAccount(null);
    queryClient.clear();
    setDashboard(null);
    setPage(null);
    setJobs([]);
    setSelected(null);
    setError("");
    setNotice("");
  }, []);
  const closeDetail = useCallback(() => setSelected(null), []);
  function applyFilters(next: Filters) {
    setInput(next.q);
    setQuery(next.q);
    setLevel(next.level);
    setDays(String(next.days));
    setService(next.service);
    setRegion(next.region);
    setTrace(next.trace);
    setCursor(undefined);
    setHistory([]);
  }
  async function createJob(type: string) {
    setError("");
    try {
      await api("/jobs", {
        method: "POST",
        body: JSON.stringify({
          type,
          filters: { ...filters, days: Number(days) },
        }),
      });
      setNotice(
        type === "export"
          ? "已建立匯出任務，完成後可於背景任務下載。"
          : "已建立搜尋索引任務。",
      );
      await loadJobs();
    } catch (e) {
      setError((e as Error).message);
    }
  }
  function changeFilter(change: () => void) {
    change();
    setCursor(undefined);
    setHistory([]);
  }
  if (!authReady)
    return <div className="loading-screen">PULSE · 正在連線…</div>;
  if (!role)
    return (
      <Login
        onLogin={(u) => {
          setAccount(u);
          setRole(u.role);
        }}
      />
    );
  const summary = dashboard?.summary;
  const titles: Record<string, string> = {
    overview: "系統總覽",
    logs: "日誌探索",
    services: "服務健康",
    jobs: "背景任務",
    system: "系統資訊",
  };
  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <span className="brand-icon">
            <Icon name="pulse" size={25} />
          </span>
          PULSE<span className="brand-dot">.</span>
        </div>
        <div className="workspace">
          <span className="workspace-avatar">P</span>
          <div>
            Portfolio workspace<small>DEMO ENVIRONMENT</small>
          </div>
          <span className="green-dot" />
        </div>
        <div className="nav-label">WORKSPACE</div>
        <nav>
          {[
            ["overview", "grid", "系統總覽"],
            ["logs", "logs", "日誌探索"],
            ["services", "box", "服務健康"],
            ["jobs", "clock", "背景任務"],
            ["system", "info", "系統資訊"],
          ].map(([id, icon, title]) => (
            <button
              key={id}
              className={tab === id ? "nav-item selected" : "nav-item"}
              onClick={() => setTab(id)}
            >
              <Icon name={icon} />
              {title}
              {id === "jobs" &&
                jobs.some(
                  (j) => j.status === "queued" || j.status === "running",
                ) && <span className="nav-count">●</span>}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="demo-card">
            <span className="eyebrow">BUILT TO EXPLAIN</span>
            <h3>讓技術，有跡可循。</h3>
            <p>
              React · REST API
              <br />
              SQL · Async jobs · Search
            </p>
            <span className="demo-tag">面試作品 / v2.0</span>
          </div>
          <div className="profile">
            <span className="avatar">
              {initials(account?.name || "Engineer")}
            </span>
            <div>
              {account?.name || "Engineer"}
              <small>{role === "admin" ? "管理員" : "檢視者"}</small>
            </div>
            <button
              aria-label="登出"
              title="登出"
              onClick={() =>
                void logout().catch((e) => setError((e as Error).message))
              }
            >
              <Icon name="logout" size={18} />
            </button>
          </div>
        </div>
      </aside>
      <main>
        <header className="topbar">
          <div>
            <span className="muted">工作空間</span>
            <span className="breadcrumb">/</span>
            {titles[tab]}
          </div>
          <div className="topbar-right">
            <span className="demo-pill">
              <span className="green-dot" /> 固定模擬資料
            </span>
            {account && (
              <AccountMenu
                user={account}
                onUpdated={setAccount}
                onLogout={logout}
              />
            )}
          </div>
        </header>
        <div className="content" aria-busy={busy}>
          <div className="page-heading">
            <div>
              <div className="eyebrow">OBSERVABILITY / {tab.toUpperCase()}</div>
              <h1>
                {titles[tab]}
                <span className="heading-dot">.</span>
              </h1>
              <p>掌握服務脈動，從訊號找到答案。</p>
            </div>
            <div className="heading-actions">
              <button
                className="secondary"
                onClick={() => {
                  queryClient.invalidateQueries({ queryKey: ["system"] });
                  setRefresh((x) => x + 1);
                }}
                disabled={busy}
              >
                <Icon name="refresh" size={16} />
                {busy ? "更新中…" : "重新整理"}
              </button>
              <button
                className="primary"
                disabled={role !== "admin"}
                onClick={() => createJob("export")}
              >
                <Icon name="arrow" size={16} />
                匯出日誌
              </button>
            </div>
          </div>
          {error && (
            <div className="error" role="alert">
              {error}
            </div>
          )}
          {notice && (
            <div className="notice" role="status">
              {notice}
              <button aria-label="關閉通知" onClick={() => setNotice("")}>
                ×
              </button>
            </div>
          )}
          <div className="environment">
            <span>
              <Icon name="check" size={16} />
              <b>示範資料已連線</b>
              <span className="muted">
                資料基準 {system?.referenceDate.slice(0, 10) || "2026-12-30"}{" "}
                UTC · 非即時監控
              </span>
            </span>
            <span className="environment-stack">
              {system?.database || "連線中"} <span>/</span>{" "}
              {page?.engine || system?.search || "SQL"}
            </span>
          </div>
          {["overview", "logs", "services"].includes(tab) && (
            <div className="filterbar">
              <div className="search-input">
                <Icon name="search" size={17} />
                <input
                  aria-label="搜尋日誌"
                  placeholder="搜尋服務、日誌訊息或 trace ID…"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                />
                {input && (
                  <button aria-label="清除搜尋" onClick={() => setInput("")}>
                    ×
                  </button>
                )}
              </div>
              <select
                aria-label="日誌等級"
                value={level}
                onChange={(e) => changeFilter(() => setLevel(e.target.value))}
              >
                <option value="all">所有等級</option>
                <option value="error">ERROR</option>
                <option value="warn">WARN</option>
                <option value="info">INFO</option>
              </select>
              <select
                aria-label="時間範圍"
                value={days}
                onChange={(e) => changeFilter(() => setDays(e.target.value))}
              >
                <option value="90">最近 90 天</option>
                <option value="30">最近 30 天</option>
                <option value="7">最近 7 天</option>
              </select>
            </div>
          )}
          {["overview", "logs", "services"].includes(tab) && (
            <>
              <div className="extra-filters">
                <select
                  aria-label="服務篩選"
                  value={service}
                  onChange={(e) =>
                    changeFilter(() => setService(e.target.value))
                  }
                >
                  <option value="">所有服務</option>
                  {facets.data?.services.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="區域篩選"
                  value={region}
                  onChange={(e) =>
                    changeFilter(() => setRegion(e.target.value))
                  }
                >
                  <option value="">所有區域</option>
                  {facets.data?.regions.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
                {trace && (
                  <button
                    className="secondary trace-filter"
                    onClick={() => changeFilter(() => setTrace(""))}
                  >
                    Trace: {trace} ×
                  </button>
                )}
                <span className="updated-at">
                  {state.query.data
                    ? "更新於 " +
                      new Date(state.query.data.generatedAt).toLocaleTimeString(
                        "zh-TW",
                        { hour12: false },
                      )
                    : "正在查詢…"}
                </span>
              </div>
              <SavedSearches
                filters={filters}
                onApply={applyFilters}
                onError={setError}
              />
            </>
          )}
          {error && (
            <button
              className="secondary retry-action"
              onClick={() => setRefresh((x) => x + 1)}
            >
              重試查詢
            </button>
          )}
          {busy && !dashboard && (
            <div className="skeleton-grid" aria-label="正在載入資料">
              {[0, 1, 2, 3].map((n) => (
                <div key={n} />
              ))}
            </div>
          )}
          {tab === "overview" && dashboard && (
            <>
              <div className="metric-grid">
                {[
                  [
                    "日誌事件",
                    number(summary?.total || 0),
                    "logs",
                    "所選條件內的事件總數",
                    "mint",
                  ],
                  [
                    "平均延遲",
                    number(summary?.avg_latency || 0) + " ms",
                    "clock",
                    "依事件 latency 欄位計算",
                    "blue",
                  ],
                  [
                    "錯誤比例",
                    (
                      (Number(summary?.errors || 0) /
                        Math.max(1, Number(summary?.total || 0))) *
                      100
                    ).toFixed(2) + "%",
                    "alert",
                    number(summary?.errors || 0) + " 筆 ERROR 事件",
                    "orange",
                  ],
                  [
                    "服務數量",
                    number(summary?.services || 0),
                    "box",
                    "所選條件內的不重複服務",
                    "purple",
                  ],
                ].map(([label, value, icon, note, color]) => (
                  <article className="metric" key={label}>
                    <div className="metric-top">
                      <span>{label}</span>
                      <span className={"metric-icon " + color}>
                        <Icon name={icon} size={19} />
                      </span>
                    </div>
                    <strong>{value}</strong>
                    {label === "服務數量" ? (
                      <CompositionStrip services={dashboard?.services || []} />
                    ) : (
                      <Sparkline
                        values={(dashboard?.trend || []).map((p) =>
                          label === "日誌事件"
                            ? Number(p.total)
                            : label === "平均延遲"
                              ? Number(p.latency)
                              : (Number(p.errors) /
                                  Math.max(1, Number(p.total))) *
                                100,
                        )}
                        color={
                          label === "日誌事件"
                            ? "#28c76f"
                            : label === "平均延遲"
                              ? "#00bad1"
                              : "#ff9f43"
                        }
                        kind={label === "日誌事件" ? "bars" : "line"}
                      />
                    )}
                    <small>{note}</small>
                  </article>
                ))}
              </div>
              <div className="visual-grid">
                <Trend data={dashboard?.trend || []} />
                <ServiceDistribution
                  services={dashboard?.services || []}
                  onView={() => setTab("services")}
                />
              </div>
            </>
          )}
          {(tab === "overview" || tab === "logs") && (
            <section className="panel logs-panel">
              <div className="panel-heading">
                <div>
                  <h2>
                    {tab === "overview" ? "日誌事件" : "日誌探索"}{" "}
                    <span className="count-badge">
                      {page?.items.length || 0}
                    </span>
                  </h2>
                  <p>依事件時間與 ID 遞減 · 游標分頁 · 每頁最多 25 筆</p>
                </div>
                <span className="query-info">
                  {page?.engine || "SQL"} · {page?.durationMs || 0} ms{" "}
                  {busy && "· 更新中"}
                </span>
              </div>
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>時間 (UTC)</th>
                      <th>等級</th>
                      <th>服務</th>
                      <th>訊息</th>
                      <th>延遲</th>
                      <th>追蹤</th>
                    </tr>
                  </thead>
                  <tbody>
                    {page?.items.map((log) => (
                      <tr key={log.id}>
                        <td className="mono muted">
                          {log.created_at.slice(5, 19).replace("T", " ")}
                        </td>
                        <td>
                          <span className={"level " + log.level}>
                            <i />
                            {labels[log.level]}
                          </span>
                        </td>
                        <td className="service-cell">
                          <span className="service-symbol">◇</span>
                          {log.service}
                        </td>
                        <td className="message-cell" title={log.message}>
                          {log.message}
                        </td>
                        <td className="mono">
                          {log.latency}
                          <small> ms</small>
                        </td>
                        <td>
                          <button
                            className="trace-button"
                            aria-label={"檢視日誌 " + log.id}
                            onClick={() => setSelected(log)}
                          >
                            ↗
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {!page?.items.length && (
                <div className="empty">
                  {busy
                    ? "正在載入日誌…"
                    : "找不到符合條件的日誌，請調整搜尋或篩選。"}
                </div>
              )}
              <div className="table-footer">
                <span>僅載入目前頁面，避免一次渲染大量資料</span>
                <div>
                  <button
                    className="secondary compact"
                    disabled={!history.length || busy}
                    onClick={() => {
                      setCursor(history.at(-1));
                      setHistory((h) => h.slice(0, -1));
                    }}
                  >
                    ← 上一頁
                  </button>
                  <span>{history.length + 1}</span>
                  <button
                    className="secondary compact"
                    disabled={!page?.nextCursor || busy}
                    onClick={() => {
                      setHistory((h) => [...h, cursor]);
                      setCursor(page?.nextCursor || undefined);
                    }}
                  >
                    下一頁 →
                  </button>
                </div>
              </div>
            </section>
          )}
          {tab === "services" && (
            <section className="panel">
              <div className="panel-heading">
                <div>
                  <h2>服務健康明細</h2>
                  <p>健康判斷：錯誤比例超過 5% 標記需關注</p>
                </div>
              </div>
              <div className="services-grid">
                {dashboard?.services.map((s) => (
                  <article className="service-card" key={s.service}>
                    <div>
                      <Icon name="box" />
                      <span
                        className={
                          Number(s.errors) / Number(s.total) > 0.05
                            ? "health warn"
                            : "health"
                        }
                      >
                        {Number(s.errors) / Number(s.total) > 0.05
                          ? "需關注"
                          : "正常"}
                      </span>
                    </div>
                    <h3>{s.service}</h3>
                    <dl>
                      <div>
                        <dt>日誌事件</dt>
                        <dd>{number(s.total)}</dd>
                      </div>
                      <div>
                        <dt>平均延遲</dt>
                        <dd>{number(s.latency)} ms</dd>
                      </div>
                      <div>
                        <dt>錯誤比例</dt>
                        <dd>
                          {((Number(s.errors) / Number(s.total)) * 100).toFixed(
                            2,
                          )}
                          %
                        </dd>
                      </div>
                    </dl>
                  </article>
                ))}
              </div>
              {!dashboard?.services.length && (
                <div className="empty">沒有符合條件的服務</div>
              )}
            </section>
          )}
          {tab === "jobs" && (
            <section className="panel">
              <div className="panel-heading">
                <div>
                  <h2>非同步任務</h2>
                  <p>
                    每 2 秒查詢狀態 · 任務持久化於資料庫 ·
                    任務歸屬帳號，重新登入後仍可下載
                  </p>
                </div>
                <button
                  className="secondary"
                  disabled={role !== "admin"}
                  onClick={() => createJob("reindex")}
                >
                  建立搜尋索引
                </button>
              </div>
              <p className="section-note">
                匯出套用建立任務時的篩選，分批產生檔案。獨立 worker
                顯示進度，失敗最多執行三次；索引以新版本建立後切換。下載僅限原帳號。
              </p>
              {jobs.length === 0 ? (
                <div className="empty">
                  尚無背景任務。使用「匯出日誌」建立第一個任務。
                </div>
              ) : (
                <div className="job-list">
                  {jobs.map((j) => (
                    <article key={j.id}>
                      <span className="job-icon">
                        <Icon name={j.type === "export" ? "arrow" : "search"} />
                      </span>
                      <div>
                        <h3>
                          {j.type === "export"
                            ? "日誌 CSV 匯出"
                            : "Elasticsearch 索引"}
                        </h3>
                        <small className="mono">
                          {j.id} ·{" "}
                          {new Date(j.created_at).toLocaleString("zh-TW")}
                        </small>
                        <div className="job-progress">
                          <progress max={100} value={j.progress || 0} />
                          <span>
                            {j.progress || 0}% · {number(j.processed || 0)} 筆 ·
                            第 {j.attempts || 0}/3 次
                          </span>
                        </div>
                        {j.error && <p className="error">{j.error}</p>}
                      </div>
                      <span className={"job-status " + j.status}>
                        {
                          (
                            {
                              queued: "排隊中",
                              running: "執行中",
                              completed: "已完成",
                              failed: "失敗",
                            } as Record<string, string>
                          )[j.status]
                        }
                      </span>
                      {j.status === "completed" && j.type === "export" && (
                        <a
                          className="text-button"
                          href={"/api/jobs/" + j.id + "/download"}
                          download
                        >
                          下載 CSV ↓
                        </a>
                      )}
                    </article>
                  ))}
                </div>
              )}
            </section>
          )}
          {tab === "system" && (
            <section className="panel">
              <div className="panel-heading">
                <div>
                  <h2>執行環境與設計</h2>
                  <p>呈現目前執行狀態與面試說明重點</p>
                </div>
              </div>
              <div className="system-grid">
                {[
                  ["資料庫", system?.database],
                  ["搜尋引擎", system?.search],
                  ["任務處理", system?.queue],
                  ["啟動後 API 請求", number(system?.requests || 0)],
                  ["API 伺服器錯誤", number(system?.errors || 0)],
                  ["聚合快取", `${system?.cacheEntries || 0} 組 / TTL 15 秒`],
                  ["示範資料", system?.dataset || "—"],
                  [
                    "權限",
                    role === "admin" ? "管理員 / 可建立任務" : "檢視者 / 唯讀",
                  ],
                ].map(([k, v]) => (
                  <div key={k}>
                    <span>{k}</span>
                    <strong>{v}</strong>
                  </div>
                ))}
              </div>
              {role === "admin" && <AuditPanel />}
              <div className="architecture">
                <h3>資料流</h3>
                <div className="docs-links">
                  <a
                    className="secondary"
                    href="/api/docs"
                    target="_blank"
                    rel="noreferrer"
                  >
                    開啟 API 文件 ↗
                  </a>
                  <a
                    className="secondary"
                    href="/api/openapi"
                    target="_blank"
                    rel="noreferrer"
                  >
                    OpenAPI JSON ↗
                  </a>
                </div>
                <p>React → 同源 REST API → SQL / Elasticsearch</p>
                <p>
                  背景任務 → 資料庫佇列 → 獨立 worker（租約與重試）→ CSV /
                  搜尋索引
                </p>
                <p>
                  效能設計：300ms 搜尋防抖、取消過期請求、游標分頁、每日聚合、15
                  秒快取。
                </p>
                <p>
                  本作品目前使用預先建立的模擬資料；尚未串接真實
                  agent、告警通知或即時串流。
                </p>
              </div>
            </section>
          )}
          <footer>
            <span>
              <span className="green-dot" /> PULSE OBSERVABILITY
            </span>
            <span>Designed for clarity. Built for exploration.</span>
            <span>PORTFOLIO / 2026</span>
          </footer>
        </div>
      </main>
      {selected && (
        <DetailDrawer
          log={selected}
          onClose={closeDetail}
          onTrace={(trace) => {
            setTab("logs");
            applyFilters({ ...filters, q: "", trace });
            setSelected(null);
          }}
        />
      )}
    </div>
  );
}
createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <QueryClientProvider client={queryClient}>
      <App />
    </QueryClientProvider>
  </React.StrictMode>,
);
