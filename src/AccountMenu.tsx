import { useCallback, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { api, type User } from "./api";
import { Icon } from "./components";

export function initials(name: string) {
  const words = name.trim().split(/\s+/);
  return (
    (words.length > 1
      ? words
          .slice(0, 2)
          .map((w) => Array.from(w)[0])
          .join("")
      : Array.from(name.trim()).slice(0, 2).join("")
    ).toUpperCase() || "U"
  );
}

function AccountSettings({
  user,
  onUpdated,
  onClose,
}: {
  user: User;
  onUpdated: (user: User) => void;
  onClose: () => void;
}) {
  const [name, setName] = useState(user.name),
    [email, setEmail] = useState(user.email),
    [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [saved, setSaved] = useState(false);
  const panel = useRef<HTMLElement>(null);
  const first = useRef<HTMLInputElement>(null);
  const titleId = useId();
  const emailChanged = email.trim().toLowerCase() !== user.email;
  useEffect(() => {
    first.current?.focus();
    const keyboard = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      }
      if (event.key !== "Tab") return;
      const elements = panel.current?.querySelectorAll<HTMLElement>(
        'button:not(:disabled),input:not(:disabled):not([tabindex="-1"])',
      );
      if (!elements?.length) return;
      const start = elements[0],
        end = elements[elements.length - 1];
      if (event.shiftKey && document.activeElement === start) {
        event.preventDefault();
        end.focus();
      } else if (!event.shiftKey && document.activeElement === end) {
        event.preventDefault();
        start.focus();
      }
    };
    document.addEventListener("keydown", keyboard);
    return () => document.removeEventListener("keydown", keyboard);
  }, [onClose]);
  function changed() {
    setSaved(false);
    setError("");
  }
  return (
    <div className="modal-backdrop account-backdrop" onClick={onClose}>
      <section
        ref={panel}
        className="account-settings"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="account-settings-heading">
          <div>
            <span className="eyebrow">MY ACCOUNT</span>
            <h2 id={titleId}>帳號設定</h2>
            <p>更新個人資料與登入電子郵件。</p>
          </div>
          <button
            className="account-close"
            aria-label="關閉帳號設定"
            onClick={onClose}
          >
            ×
          </button>
        </div>
        <div className="account-settings-profile">
          <span className="avatar">{initials(user.name)}</span>
          <div>
            <strong>{user.name}</strong>
            <small>{user.email}</small>
          </div>
          <span className="account-role">
            {user.role === "admin" ? "管理員" : "檢視者"}
          </span>
        </div>
        <form
          onSubmit={async (event) => {
            event.preventDefault();
            setBusy(true);
            setError("");
            setSaved(false);
            try {
              const result = await api<{ user: User }>("/account", {
                method: "PATCH",
                body: JSON.stringify({
                  name: name.trim(),
                  email: email.trim(),
                  ...(emailChanged ? { currentPassword: password } : {}),
                }),
              });
              onUpdated(result.user);
              setName(result.user.name);
              setEmail(result.user.email);
              setPassword("");
              setSaved(true);
            } catch (e) {
              setError((e as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          <label>
            顯示名稱
            <input
              ref={first}
              name="name"
              autoComplete="name"
              value={name}
              maxLength={80}
              required
              disabled={busy}
              onChange={(e) => {
                setName(e.target.value);
                changed();
              }}
            />
          </label>
          <label>
            登入電子郵件
            <input
              name="email"
              type="email"
              autoComplete="username"
              value={email}
              maxLength={254}
              required
              disabled={busy}
              onChange={(e) => {
                setEmail(e.target.value);
                changed();
              }}
            />
          </label>
          <label>
            帳號角色
            <input
              value={user.role === "admin" ? "管理員" : "檢視者"}
              readOnly
              tabIndex={-1}
            />
          </label>
          <p className="account-field-note">角色由系統指派。</p>
          {emailChanged && (
            <>
              <label>
                目前密碼
                <input
                  name="currentPassword"
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  maxLength={128}
                  required
                  disabled={busy}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    changed();
                  }}
                />
              </label>
              <p className="account-field-note">
                變更電子郵件後，請使用新地址登入；其他登入中的工作階段會失效。
              </p>
            </>
          )}
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          {saved && (
            <p className="account-saved" role="status">
              <Icon name="check" size={16} />
              帳號資料已儲存
            </p>
          )}
          <div className="account-settings-actions">
            <button className="secondary" type="button" onClick={onClose}>
              關閉
            </button>
            <button
              className="primary"
              type="submit"
              disabled={busy || !name.trim() || !email.trim()}
            >
              {busy ? "儲存中…" : "儲存變更"}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}

export function AccountMenu({
  user,
  onUpdated,
  onLogout,
}: {
  user: User;
  onUpdated: (user: User) => void;
  onLogout: () => Promise<void>;
}) {
  const [open, setOpen] = useState(false),
    [settings, setSettings] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const container = useRef<HTMLDivElement>(null),
    trigger = useRef<HTMLButtonElement>(null),
    menu = useRef<HTMLDivElement>(null);
  const menuId = useId();
  const closeSettings = useCallback(() => {
    setSettings(false);
    trigger.current?.focus();
  }, []);
  useEffect(() => {
    if (!open) return;
    menu.current
      ?.querySelector<HTMLButtonElement>('[role="menuitem"]')
      ?.focus();
    const outside = (event: PointerEvent) => {
      if (!container.current?.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setOpen(false);
        trigger.current?.focus();
      }
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);
  return (
    <>
      <div className="account-menu" ref={container}>
        <button
          ref={trigger}
          className="avatar-button"
          aria-label="帳號選單"
          aria-haspopup="menu"
          aria-expanded={open}
          aria-controls={open ? menuId : undefined}
          onClick={() => {
            setError("");
            setOpen((v) => !v);
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setOpen(true);
            }
          }}
        >
          <span className="avatar small" aria-hidden="true">
            {initials(user.name)}
          </span>
          <span className="avatar-status" aria-hidden="true" />
        </button>
        {open && (
          <div className="account-dropdown">
            <div className="account-dropdown-profile">
              <span className="avatar" aria-hidden="true">
                {initials(user.name)}
              </span>
              <div>
                <strong>{user.name}</strong>
                <small>{user.email}</small>
                <span>{user.role === "admin" ? "管理員" : "檢視者"}</span>
              </div>
            </div>
            <div
              id={menuId}
              ref={menu}
              role="menu"
              aria-label="使用者選單"
              onKeyDown={(e) => {
                if (
                  !["ArrowDown", "ArrowUp", "Home", "End", "Tab"].includes(
                    e.key,
                  )
                )
                  return;
                if (e.key === "Tab") {
                  setOpen(false);
                  return;
                }
                e.preventDefault();
                const items = Array.from(
                  menu.current?.querySelectorAll<HTMLButtonElement>(
                    '[role="menuitem"]:not(:disabled)',
                  ) || [],
                );
                const current = items.indexOf(
                  document.activeElement as HTMLButtonElement,
                );
                items[
                  e.key === "Home"
                    ? 0
                    : e.key === "End"
                      ? items.length - 1
                      : (current +
                          (e.key === "ArrowDown" ? 1 : -1) +
                          items.length) %
                        items.length
                ]?.focus();
              }}
            >
              <button
                role="menuitem"
                disabled={busy}
                onClick={() => {
                  setOpen(false);
                  setSettings(true);
                }}
              >
                <Icon name="user" size={18} />
                帳號設定<span>›</span>
              </button>
              <div className="account-menu-divider" role="separator" />
              <button
                role="menuitem"
                className="account-logout"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  setError("");
                  try {
                    await onLogout();
                  } catch (e) {
                    setError((e as Error).message);
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                <Icon name="logout" size={18} />
                {busy ? "登出中…" : "登出"}
              </button>
            </div>
            {error && (
              <p className="error account-menu-error" role="alert">
                {error}
              </p>
            )}
          </div>
        )}
      </div>
      {settings &&
        createPortal(
          <AccountSettings
            user={user}
            onUpdated={onUpdated}
            onClose={closeSettings}
          />,
          document.body,
        )}
    </>
  );
}
