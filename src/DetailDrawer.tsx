import { useEffect, useRef, useState } from "react";
import type { Log } from "./api";
export function DetailDrawer({
  log,
  onClose,
  onTrace,
}: {
  log: Log;
  onClose: () => void;
  onTrace: (trace: string) => void;
}) {
  const container = useRef<HTMLElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement;
    close.current?.focus();
    const keys = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
      if (event.key === "Tab") {
        const items = container.current?.querySelectorAll<HTMLButtonElement>(
          "button:not(:disabled)",
        );
        if (!items?.length) return;
        const first = items[0],
          last = items[items.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener("keydown", keys);
    return () => {
      document.removeEventListener("keydown", keys);
      previous?.focus();
    };
  }, [onClose]);
  return (
    <div className="modal-backdrop drawer-backdrop" onClick={onClose}>
      <section
        ref={container}
        role="dialog"
        aria-modal="true"
        aria-labelledby="detail-title"
        className="detail-modal detail-drawer"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          ref={close}
          className="modal-close"
          aria-label="關閉日誌詳情"
          onClick={onClose}
        >
          ×
        </button>
        <span className="eyebrow">TRACE EXPLORER</span>
        <h2 id="detail-title">日誌事件 #{log.id}</h2>
        <span className={"level " + log.level}>{log.level.toUpperCase()}</span>
        <div className="drawer-actions">
          <button
            className="secondary"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(log.trace_id);
                setCopied(true);
              } catch {
                setCopied(false);
              }
            }}
          >
            {copied ? "已複製" : "複製 trace ID"}
          </button>
          <button className="primary" onClick={() => onTrace(log.trace_id)}>
            搜尋相同 trace
          </button>
        </div>
        <dl>
          {Object.entries(log).map(([k, v]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd>{String(v)}</dd>
            </div>
          ))}
        </dl>
      </section>
    </div>
  );
}
