import { QueryClient, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, type Explore, type Job, type System } from "./api";
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 15000, retry: 1, refetchOnWindowFocus: false },
  },
});
export function useExplore(
  params: string,
  cursor: string | undefined,
  enabled: boolean,
  refresh: number,
) {
  const client = useQueryClient();
  const dashboard = useQuery<Explore>({
    queryKey: ["dashboard", params],
    queryFn: ({ signal }) => api("/explore?" + params, { signal }),
    enabled: false,
  });
  const query = useQuery({
    queryKey: ["explore", params, cursor, refresh],
    enabled,
    queryFn: async ({ signal }) => {
      const cached = client.getQueryData<Explore>(["dashboard", params]);
      let result = await api<Explore>(
        "/explore?" +
          params +
          (cursor ? "&cursor=" + encodeURIComponent(cursor) : "") +
          "&includeSummary=" +
          (!cursor || !cached),
        { signal },
      );
      if (cached && cached.engine !== result.engine && !result.summary)
        result = await api<Explore>(
          "/explore?" +
            params +
            (cursor ? "&cursor=" + encodeURIComponent(cursor) : "") +
            "&includeSummary=true",
          { signal },
        );
      if (result.summary) client.setQueryData(["dashboard", params], result);
      return result;
    },
  });
  const system = useQuery({
    queryKey: ["system", refresh],
    queryFn: ({ signal }) => api<System>("/system", { signal }),
    enabled,
  });
  return { query, dashboard: dashboard.data, system: system.data };
}
export function useJobs(enabled: boolean, tab: string) {
  return useQuery({
    queryKey: ["jobs"],
    queryFn: ({ signal }) => api<Job[]>("/jobs", { signal }),
    enabled,
    refetchInterval: (q) =>
      tab === "jobs" ||
      q.state.data?.some((j) => j.status === "queued" || j.status === "running")
        ? 2000
        : false,
  });
}
