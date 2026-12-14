import { useState } from "react";
import { api, type User } from "./api";
import { Icon } from "./components";
export function Login({ onLogin }: { onLogin: (user: User) => void }) {
  const [email, setEmail] = useState("admin@example.test");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <div className="login">
      <div className="login-brand">
        <div className="brand">
          <span className="brand-icon">
            <Icon name="pulse" size={28} />
          </span>
          PULSE<span className="brand-dot">.</span>
        </div>
        <h1>看見系統的每一次脈動。</h1>
        <p>
          從服務健康到日誌追蹤，
          <br />
          讓每一個訊號都有答案。
        </p>
        <div className="login-visual">
          {Array.from({ length: 9 }, (_, i) => (
            <span key={i} />
          ))}
        </div>
        <small>OBSERVABILITY WORKSPACE / PORTFOLIO EDITION</small>
      </div>
      <form
        className="login-form"
        onSubmit={async (event) => {
          event.preventDefault();
          setBusy(true);
          setError("");
          try {
            const result = await api<{ user: User }>("/session", {
              method: "POST",
              body: JSON.stringify({ email, password }),
            });
            onLogin(result.user);
          } catch (e) {
            setError((e as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <span className="eyebrow">WELCOME TO PULSE</span>
        <h2>進入監控工作台</h2>
        <p>使用個別帳號登入，角色由伺服器指派。</p>
        <label>
          電子郵件
          <input
            autoComplete="username"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
        </label>
        <label>
          密碼
          <input
            autoComplete="current-password"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
        </label>
        <div className="demo-note">
          {window.location.hostname ===
          "pulse-observatory-c9xx.onrender.com" ? (
            <>
              示範檢視者：viewer@example.test
              <br />
              示範密碼：PulseDemo-2026
            </>
          ) : (
            <>
              管理員：admin@example.test
              <br />
              檢視者：viewer@example.test
              <br />
              請使用本機 .env 中對應帳號的密碼。
            </>
          )}
        </div>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <button className="primary" disabled={busy}>
          {busy ? "登入中…" : "登入工作台"}
          <span>→</span>
        </button>
        <small>HttpOnly Session · Server-assigned Roles</small>
      </form>
    </div>
  );
}
