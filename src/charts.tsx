import { useEffect, useId, useRef, useState } from "react";
import type { Dashboard } from "./api";
import { number } from "./format";

const palette = [
  "#7367f0",
  "#00bad1",
  "#28c76f",
  "#ff9f43",
  "#ea5455",
  "#a8a4b4",
  "#b6aff7",
  "#68b7c1",
];
type Point = Dashboard["trend"][number];
type SeriesKey = "total" | "errors" | "latency";
const series: Record<
  SeriesKey,
  { label: string; color: string; unit: string }
> = {
  total: { label: "日誌事件", color: "#7367f0", unit: "筆" },
  errors: { label: "錯誤事件", color: "#ea5455", unit: "筆" },
  latency: { label: "平均延遲", color: "#00bad1", unit: "ms" },
};
const value = (p: Point, key: SeriesKey) => Number(p[key]);

export function Sparkline({
  values,
  color,
  kind = "line",
}: {
  values: number[];
  color: string;
  kind?: "line" | "bars";
}) {
  if (!values.length) return <div className="metric-spark empty-spark" />;
  const max = Math.max(1, ...values);
  const points = values
    .map(
      (v, i) =>
        `${2 + (i / Math.max(1, values.length - 1)) * 196},${35 - (v / max) * 29}`,
    )
    .join(" ");
  return (
    <svg
      className="metric-spark"
      viewBox="0 0 200 40"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      {kind === "bars" ? (
        values.map((v, i) => (
          <rect
            key={i}
            x={(i / values.length) * 200}
            y={38 - (v / max) * 34}
            width={Math.max(0.5, 200 / values.length - 1)}
            height={(v / max) * 34}
            fill={color}
            opacity={i === values.length - 1 ? 1 : 0.65}
          />
        ))
      ) : (
        <>
          <polygon
            points={`2,39 ${points} 198,39`}
            fill={color}
            opacity=".08"
          />
          <polyline
            points={points}
            fill="none"
            stroke={color}
            strokeWidth="1.6"
            vectorEffect="non-scaling-stroke"
          />
          <circle
            cx={values.length > 1 ? 198 : 2}
            cy={35 - (values.at(-1)! / max) * 29}
            r="2"
            fill={color}
          />
        </>
      )}
    </svg>
  );
}

export function CompositionStrip({
  services,
}: {
  services: Dashboard["services"];
}) {
  const sum = services.reduce((n, s) => n + Number(s.total), 0);
  return (
    <div className="metric-composition" aria-hidden="true">
      {services.map((s, i) => (
        <span
          key={s.service}
          style={{
            width: `${(Number(s.total) / Math.max(1, sum)) * 100}%`,
            background: palette[i % palette.length],
          }}
        />
      ))}
    </div>
  );
}

export function Trend({ data }: { data: Dashboard["trend"] }) {
  const [metric, setMetric] = useState<"total" | "latency">("total");
  const [mode, setMode] = useState<"line" | "bars">("line");
  const [visible, setVisible] = useState({
    total: true,
    errors: true,
    latency: true,
  });
  const [selected, setSelected] = useState<number | null>(null);
  const [focused, setFocused] = useState(false);
  const [width, setWidth] = useState(650);
  const container = useRef<HTMLDivElement>(null);
  const gradientId = useId();
  const tooltipId = useId();
  useEffect(() => {
    const observer = new ResizeObserver((entries) =>
      setWidth(Math.max(220, entries[0].contentRect.width)),
    );
    if (container.current) observer.observe(container.current);
    return () => observer.disconnect();
  }, [data.length, metric, visible]);
  const keys: SeriesKey[] =
    metric === "total" ? ["total", "errors"] : ["latency"];
  const shown = keys.filter((k) => visible[k]);
  const rawMax = Math.max(
    1,
    ...data.flatMap((p) => shown.map((k) => value(p, k))),
  );
  const magnitude = 10 ** Math.floor(Math.log10(rawMax));
  const max = Math.ceil(rawMax / magnitude / 2) * magnitude * 2;
  const left = 42,
    right = width - 16,
    top = 19,
    bottom = 209;
  const x = (i: number) =>
    data.length === 1
      ? (left + right) / 2
      : left + (i / (data.length - 1)) * (right - left);
  const y = (v: number) => bottom - (v / max) * (bottom - top);
  const active = selected === null ? null : Math.min(selected, data.length - 1);
  const point = active !== null ? data[active] : null;
  const total = data.reduce((n, p) => n + Number(p.total), 0);
  const errors = data.reduce((n, p) => n + Number(p.errors), 0);
  const average = total
    ? data.reduce((n, p) => n + Number(p.latency) * Number(p.total), 0) / total
    : 0;
  const last = data.at(-1);
  const detail =
    active !== null && point
      ? `${point.day}，${shown.map((k) => `${series[k].label} ${number(value(point, k))} ${series[k].unit}`).join("，")}`
      : "無資料";
  return (
    <section className="panel chart-panel analytics-trend">
      <div className="panel-heading">
        <div>
          <h2>流量與效能趨勢</h2>
          <p>每日聚合 · UTC · 最多 90 個資料點</p>
        </div>
        <div className="segmented">
          <button
            className={metric === "total" ? "active" : ""}
            aria-pressed={metric === "total"}
            onClick={() => {
              setMetric("total");
              setSelected(null);
            }}
          >
            日誌量
          </button>
          <button
            className={metric === "latency" ? "active" : ""}
            aria-pressed={metric === "latency"}
            onClick={() => {
              setMetric("latency");
              setSelected(null);
            }}
          >
            延遲
          </button>
        </div>
      </div>
      <div className="trend-summary">
        <div>
          <span>
            {metric === "total" ? "所選期間事件總數" : "所選期間加權平均延遲"}
          </span>
          <strong>
            {number(metric === "total" ? total : average)}
            <small>{metric === "total" ? "筆" : "ms"}</small>
          </strong>
        </div>
        <div className="trend-secondary">
          <span>
            {metric === "total" ? "其中錯誤事件" : "最後一天平均延遲"}
          </span>
          <b>
            {number(metric === "total" ? errors : Number(last?.latency || 0))}
            <small>{metric === "total" ? "筆" : "ms"}</small>
          </b>
        </div>
        <div className="chart-view-toggle" aria-label="圖表顯示方式">
          <button
            aria-label="折線圖"
            aria-pressed={mode === "line"}
            className={mode === "line" ? "active" : ""}
            onClick={() => setMode("line")}
          >
            ⌁
          </button>
          <button
            aria-label="長條圖"
            aria-pressed={mode === "bars"}
            className={mode === "bars" ? "active" : ""}
            onClick={() => setMode("bars")}
          >
            ▥
          </button>
        </div>
      </div>
      <div className="chart-unit-label">
        {metric === "total" ? "事件數（筆）" : "延遲（ms）"}
      </div>
      {!data.length ? (
        <div className="empty">此條件沒有圖表資料</div>
      ) : !shown.length ? (
        <div className="empty chart-empty">請至少勾選一個圖例以顯示資料</div>
      ) : (
        <div className="interactive-chart" ref={container}>
          <div
            className="chart-keyboard-target"
            role="slider"
            tabIndex={0}
            aria-label="圖表日期"
            aria-valuemin={0}
            aria-valuemax={data.length - 1}
            aria-valuenow={active ?? data.length - 1}
            aria-valuetext={detail}
            aria-describedby={point ? tooltipId : undefined}
            onFocus={() => {
              setFocused(true);
              setSelected((current) => current ?? data.length - 1);
            }}
            onBlur={() => {
              setFocused(false);
              setSelected(null);
            }}
            onKeyDown={(event) => {
              if (
                !["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)
              )
                return;
              event.preventDefault();
              const current = active ?? data.length - 1;
              setSelected(
                event.key === "Home"
                  ? 0
                  : event.key === "End"
                    ? data.length - 1
                    : Math.max(
                        0,
                        Math.min(
                          data.length - 1,
                          current + (event.key === "ArrowRight" ? 1 : -1),
                        ),
                      ),
              );
            }}
          >
            <svg
              className="analytics-svg"
              viewBox={`0 0 ${width} 249`}
              role="img"
              aria-label={
                metric === "total" ? "每日日誌事件趨勢圖" : "每日平均延遲趨勢圖"
              }
              onPointerMove={(event) => {
                const transform = event.currentTarget.getScreenCTM();
                if (!transform) return;
                const position = new DOMPoint(
                  event.clientX,
                  event.clientY,
                ).matrixTransform(transform.inverse());
                setSelected(
                  Math.max(
                    0,
                    Math.min(
                      data.length - 1,
                      Math.round(
                        ((position.x - left) / (right - left)) *
                          Math.max(1, data.length - 1),
                      ),
                    ),
                  ),
                );
              }}
              onPointerDown={(event) => {
                const transform = event.currentTarget.getScreenCTM();
                if (!transform) return;
                const p = new DOMPoint(
                  event.clientX,
                  event.clientY,
                ).matrixTransform(transform.inverse());
                setSelected(
                  Math.max(
                    0,
                    Math.min(
                      data.length - 1,
                      Math.round(
                        ((p.x - left) / (right - left)) *
                          Math.max(1, data.length - 1),
                      ),
                    ),
                  ),
                );
              }}
              onPointerLeave={() => {
                if (!focused) setSelected(null);
              }}
            >
              <defs>
                <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                  <stop
                    offset="0%"
                    stopColor={series[shown[0]].color}
                    stopOpacity=".16"
                  />
                  <stop
                    offset="100%"
                    stopColor={series[shown[0]].color}
                    stopOpacity="0"
                  />
                </linearGradient>
              </defs>
              {[0, 1, 2, 3, 4].map((i) => (
                <g key={i}>
                  <line
                    x1={left}
                    x2={right}
                    y1={y((max * i) / 4)}
                    y2={y((max * i) / 4)}
                    stroke="#eeecf3"
                    strokeDasharray="3 5"
                  />
                  <text
                    x={left - 10}
                    y={y((max * i) / 4) + 4}
                    textAnchor="end"
                    className="axis-label"
                  >
                    {number((max * i) / 4)}
                  </text>
                </g>
              ))}
              {data
                .filter(
                  (_, i) =>
                    i %
                      Math.max(
                        1,
                        Math.ceil(data.length / (width < 400 ? 3 : 6)),
                      ) ===
                    0,
                )
                .map((p) => (
                  <text
                    key={p.day}
                    x={x(data.indexOf(p))}
                    y="236"
                    className="axis-label"
                    textAnchor="middle"
                  >
                    {p.day.slice(5).replace("-", "/")}
                  </text>
                ))}
              {mode === "line" ? (
                <>
                  {data.length > 1 && (
                    <polygon
                      points={`${x(0)},${bottom} ${data.map((p, i) => `${x(i)},${y(value(p, shown[0]))}`).join(" ")} ${x(data.length - 1)},${bottom}`}
                      fill={`url(#${gradientId})`}
                    />
                  )}{" "}
                  {shown.map((k) => (
                    <g key={k}>
                      <polyline
                        points={data
                          .map((p, i) => `${x(i)},${y(value(p, k))}`)
                          .join(" ")}
                        fill="none"
                        stroke={series[k].color}
                        strokeWidth="2"
                        strokeLinejoin="round"
                        vectorEffect="non-scaling-stroke"
                      />
                      {data.length === 1 && (
                        <circle
                          cx={x(0)}
                          cy={y(value(data[0], k))}
                          r="3"
                          fill={series[k].color}
                        />
                      )}
                    </g>
                  ))}
                </>
              ) : (
                shown.map((k, seriesIndex) =>
                  data.map((p, i) => {
                    const slot = Math.min(
                      20,
                      (right - left) / Math.max(1, data.length),
                    );
                    const barWidth = Math.max(
                      0.8,
                      (slot * 0.72) / shown.length,
                    );
                    return (
                      <rect
                        key={k + p.day}
                        x={x(i) - slot * 0.36 + seriesIndex * barWidth}
                        y={y(value(p, k))}
                        width={barWidth}
                        height={bottom - y(value(p, k))}
                        rx="1"
                        fill={series[k].color}
                        opacity={active === null || active === i ? 1 : 0.4}
                      />
                    );
                  }),
                )
              )}
              {point && active !== null && (
                <g pointerEvents="none">
                  <line
                    x1={x(active)}
                    x2={x(active)}
                    y1={top}
                    y2={bottom}
                    stroke="#a6a0b5"
                    strokeDasharray="3 4"
                  />
                  {shown.map((k) => (
                    <circle
                      key={k}
                      cx={x(active)}
                      cy={y(value(point, k))}
                      r="4"
                      fill={series[k].color}
                      stroke="white"
                      strokeWidth="2"
                    />
                  ))}
                </g>
              )}
            </svg>
          </div>
          {point && active !== null && (
            <div
              id={tooltipId}
              role="tooltip"
              className="chart-tooltip"
              style={
                width < 400
                  ? { left: "auto", right: 8, top: 6 }
                  : {
                      left: Math.max(8, Math.min(width - 184, x(active) + 12)),
                      top: 12,
                    }
              }
            >
              <b>
                {point.day} <small>UTC</small>
              </b>
              {shown.map((k) => (
                <div key={k}>
                  <span>
                    <i style={{ background: series[k].color }} />
                    {series[k].label}
                  </span>
                  <strong>
                    {number(value(point, k))}
                    <small>{series[k].unit}</small>
                  </strong>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
      <div className="chart-bottom">
        <div className="chart-checkboxes">
          {keys.map((k) => (
            <label key={k}>
              <input
                type="checkbox"
                checked={visible[k]}
                onChange={(e) =>
                  setVisible((v) => ({ ...v, [k]: e.target.checked }))
                }
                style={{ accentColor: series[k].color }}
              />
              {series[k].label}
            </label>
          ))}
        </div>
        <span>移動游標／觸碰查看 · ← → 切換日期</span>
      </div>
    </section>
  );
}

export function ServiceDistribution({
  services,
  onView,
}: {
  services: Dashboard["services"];
  onView: () => void;
}) {
  const total = services.reduce((n, s) => n + Number(s.total), 0);
  return (
    <section className="panel distribution analytics-distribution">
      <div className="panel-heading">
        <div>
          <h2>服務事件分佈</h2>
          <p>依日誌量排序 · 占目前篩選結果</p>
        </div>
        <span className="count-badge">{services.length} 個服務</span>
      </div>
      <div className="distribution-total">
        <strong>{number(total)}</strong>
        <span>筆事件</span>
      </div>
      {total ? (
        <>
          <div
            className="composition-chart"
            role="img"
            aria-label="各服務事件占比堆疊圖"
          >
            {services.map((s, i) => (
              <div
                key={s.service}
                style={{
                  width: `${(Number(s.total) / total) * 100}%`,
                  background: palette[i % palette.length],
                }}
                title={`${s.service}: ${number(s.total)} 筆 (${((Number(s.total) / total) * 100).toFixed(1)}%)`}
              />
            ))}
          </div>
          <div className="distribution-columns">
            <span>服務</span>
            <span>事件數</span>
            <span>占比</span>
          </div>
          <div className="distribution-rows">
            {services.map((s, i) => (
              <div key={s.service}>
                <span title={s.service}>
                  <i style={{ background: palette[i % palette.length] }} />
                  {s.service}
                </span>
                <b>{number(s.total)}</b>
                <span>{((Number(s.total) / total) * 100).toFixed(1)}%</span>
              </div>
            ))}
          </div>
        </>
      ) : (
        <div className="empty">沒有符合條件的服務</div>
      )}
      <button className="text-button" onClick={onView}>
        檢視所有服務 →
      </button>
    </section>
  );
}
