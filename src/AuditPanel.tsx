import { useQuery } from "@tanstack/react-query";
import { api } from "./api";
export function AuditPanel() {
  const {
    data = [],
    isPending,
    error,
  } = useQuery({
    queryKey: ["audit"],
    queryFn: () =>
      api<
        {
          id: string;
          user_id: string;
          action: string;
          resource: string;
          created_at: string;
        }[]
      >("/audit"),
  });
  return (
    <div className="audit-panel">
      <h3>管理操作紀錄</h3>
      <p>記錄登入、建立任務與下載；不記錄密碼或 session token。</p>
      {isPending ? (
        <p>載入中…</p>
      ) : error ? (
        <p role="alert">{error.message}</p>
      ) : (
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>時間 (UTC)</th>
                <th>使用者</th>
                <th>操作</th>
                <th>資源</th>
              </tr>
            </thead>
            <tbody>
              {data.map((row) => (
                <tr key={row.id}>
                  <td className="mono">
                    {row.created_at.slice(0, 19).replace("T", " ")}
                  </td>
                  <td>{row.user_id}</td>
                  <td>{row.action}</td>
                  <td className="mono">{row.resource}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
