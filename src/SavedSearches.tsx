import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api, type SavedSearch, type Filters } from "./api";
export function SavedSearches({
  filters,
  onApply,
  onError,
}: {
  filters: Filters;
  onApply: (filters: Filters) => void;
  onError: (error: string) => void;
}) {
  const client = useQueryClient();
  const [name, setName] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { data: searches = [], error } = useQuery({
    queryKey: ["saved-searches"],
    queryFn: () => api<SavedSearch[]>("/saved-searches"),
  });
  async function mutate(path: string, method: string, body?: object) {
    setBusy(true);
    try {
      await api(path, {
        method,
        body: body ? JSON.stringify(body) : undefined,
      });
      setName("");
      setEditing(null);
      await client.invalidateQueries({ queryKey: ["saved-searches"] });
    } catch (e) {
      onError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <details className="saved-searches">
      <summary>
        常用搜尋 <span>{searches.length} 組</span>
      </summary>
      {error && (
        <p className="error" role="alert">
          {error.message}
        </p>
      )}
      <div className="saved-body">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void mutate(
              editing ? "/saved-searches/" + editing : "/saved-searches",
              editing ? "PATCH" : "POST",
              editing
                ? { name }
                : { name, filters: { ...filters, days: Number(filters.days) } },
            );
          }}
        >
          <input
            aria-label="搜尋條件名稱"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={80}
            required
            placeholder="為目前條件命名…"
          />
          <button className="primary" disabled={busy}>
            {editing ? "儲存名稱" : "儲存目前搜尋"}
          </button>
          {editing && (
            <button
              type="button"
              className="secondary"
              onClick={() => {
                setEditing(null);
                setName("");
              }}
            >
              取消
            </button>
          )}
        </form>
        <div className="saved-list">
          {searches.map((s) => (
            <div key={s.id}>
              <button
                onClick={() =>
                  onApply({ ...s.filters, days: String(s.filters.days) })
                }
              >
                {s.name}
              </button>
              <button
                aria-label={"重新命名 " + s.name}
                onClick={() => {
                  setEditing(s.id);
                  setName(s.name);
                }}
              >
                重新命名
              </button>
              <button
                aria-label={"刪除 " + s.name}
                onClick={() => void mutate("/saved-searches/" + s.id, "DELETE")}
              >
                刪除
              </button>
            </div>
          ))}
        </div>
      </div>
    </details>
  );
}
