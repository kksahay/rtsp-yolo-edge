import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { BarChart3, Clock, Layers, ShieldAlert } from "lucide-react";
import type { KpiDashboardSnapshot } from "~/contracts/vision";

export interface KpiAnalyticsPanelProps {
  kpi: KpiDashboardSnapshot;
}

const TOOLTIP_STYLE = {
  backgroundColor: "#12161D",
  border: "1px solid #323C4D",
  borderRadius: "8px",
  fontSize: "12px",
  fontFamily: '"JetBrains Mono", ui-monospace, monospace',
  color: "#F4F6F8",
};

export function KpiAnalyticsPanel({ kpi }: KpiAnalyticsPanelProps) {
  const { summary, timeSeries, classDistribution, confidenceBuckets, recentEvents } =
    kpi;

  const kpiCards = [
    {
      label: "Total detections",
      value: summary.totalDetections.toLocaleString(),
      sub: `${summary.totalFramesAnalyzed} frames scanned`,
      accent: "text-ink",
    },
    {
      label: "Active objects",
      value: summary.activeObjectsLastFrame.toLocaleString(),
      sub: "Latest inference frame",
      accent: "text-signal",
    },
    {
      label: "Mean confidence",
      value:
        summary.meanConfidence > 0
          ? `${(summary.meanConfidence * 100).toFixed(1)}%`
          : "—",
      sub: `${summary.nmsSuppressedTotal} NMS duplicates pruned`,
      accent: "text-live",
    },
    {
      label: "P95 edge latency",
      value: summary.p95LatencyMs > 0 ? `${Math.round(summary.p95LatencyMs)} ms` : "—",
      sub:
        summary.p50LatencyMs > 0
          ? `P50 ${Math.round(summary.p50LatencyMs)} ms`
          : "Waiting for samples",
      accent: "text-sky",
    },
    {
      label: "ROI intrusions",
      value: summary.roiIntrusionEvents.toLocaleString(),
      sub: "Objects inside perimeter",
      accent: summary.roiIntrusionEvents > 0 ? "text-warn" : "text-ink",
    },
    {
      label: "Workers AI live",
      value: summary.workersAiLiveFrames.toLocaleString(),
      sub:
        summary.effectiveScanFps > 0
          ? `${summary.effectiveScanFps.toFixed(2)} scan fps`
          : "Edge inference calls",
      accent: "text-ink",
    },
  ];

  return (
    <section className="space-y-6">
      {/* 6-metric KPI strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {kpiCards.map((card) => (
          <div key={card.label} className="console-panel px-4 py-3.5">
            <div className="text-xs text-ink-muted">{card.label}</div>
            <div
              className={`mt-1.5 font-mono text-2xl font-semibold tabular-nums ${card.accent}`}
            >
              {card.value}
            </div>
            <div className="mt-1 text-xs text-ink-secondary truncate">
              {card.sub}
            </div>
          </div>
        ))}
      </div>

      {/* Charts Grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Detections & Latency Timeline */}
        <div className="console-panel p-4 lg:col-span-6">
          <div className="mb-3 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Clock className="h-4 w-4 text-signal" />
              <h3 className="text-sm font-semibold text-ink">
                Detections &amp; edge latency timeline
              </h3>
            </div>
            <span className="font-mono text-xs text-ink-muted tabular-nums">
              Last {timeSeries.length} frames
            </span>
          </div>

          <div className="h-[240px] w-full">
            {timeSeries.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart
                  data={timeSeries}
                  margin={{ top: 8, right: 12, left: -16, bottom: 0 }}
                >
                  <CartesianGrid stroke="#232A36" strokeDasharray="3 3" />
                  <XAxis
                    dataKey="bucket"
                    stroke="#8B95A5"
                    tick={{ fontSize: 11, fill: "#8B95A5" }}
                  />
                  <YAxis
                    yAxisId="left"
                    allowDecimals={false}
                    stroke="#8B95A5"
                    tick={{ fontSize: 11, fill: "#8B95A5" }}
                  />
                  <YAxis
                    yAxisId="right"
                    orientation="right"
                    stroke="#38BDF8"
                    tick={{ fontSize: 11, fill: "#38BDF8" }}
                  />
                  <Tooltip contentStyle={TOOLTIP_STYLE} />
                  <Area
                    yAxisId="left"
                    type="monotone"
                    dataKey="detections"
                    name="Detections"
                    stroke="#FF5A1F"
                    fill="rgba(255, 90, 31, 0.18)"
                    strokeWidth={2}
                    isAnimationActive={false}
                  />
                  <Line
                    yAxisId="right"
                    type="monotone"
                    dataKey="latencyMs"
                    name="Latency (ms)"
                    stroke="#38BDF8"
                    strokeWidth={2}
                    dot={false}
                    isAnimationActive={false}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            ) : (
              <div className="flex h-full items-center justify-center rounded border border-dashed border-hairline font-mono text-xs text-ink-muted">
                Run frame analysis to stream live detection and latency telemetry.
              </div>
            )}
          </div>
        </div>

        {/* Class Distribution */}
        <div className="console-panel p-4 lg:col-span-3">
          <div className="mb-3 flex items-center gap-2">
            <Layers className="h-4 w-4 text-live" />
            <h3 className="text-sm font-semibold text-ink">
              Object class distribution
            </h3>
          </div>

          <div className="h-[240px] w-full">
            {classDistribution.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={classDistribution}
                  layout="vertical"
                  margin={{ top: 4, right: 16, left: 8, bottom: 0 }}
                >
                  <CartesianGrid stroke="#232A36" strokeDasharray="3 3" />
                  <XAxis
                    type="number"
                    allowDecimals={false}
                    stroke="#8B95A5"
                    tick={{ fontSize: 11, fill: "#8B95A5" }}
                  />
                  <YAxis
                    type="category"
                    dataKey="label"
                    width={68}
                    stroke="#8B95A5"
                    tick={{ fontSize: 11, fill: "#F4F6F8" }}
                  />
                  <Tooltip contentStyle={TOOLTIP_STYLE} />
                  <Bar
                    dataKey="count"
                    name="Detections"
                    fill="#22C55E"
                    radius={[0, 4, 4, 0]}
                    isAnimationActive={false}
                  />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="flex h-full items-center justify-center rounded border border-dashed border-hairline px-4 text-center font-mono text-xs text-ink-muted">
                Detected COCO classes will appear here.
              </div>
            )}
          </div>
        </div>

        {/* Confidence Histogram */}
        <div className="console-panel p-4 lg:col-span-3">
          <div className="mb-3 flex items-center gap-2">
            <BarChart3 className="h-4 w-4 text-sky" />
            <h3 className="text-sm font-semibold text-ink">
              Confidence score buckets
            </h3>
          </div>

          <div className="h-[240px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={confidenceBuckets}
                margin={{ top: 8, right: 8, left: -18, bottom: 0 }}
              >
                <CartesianGrid stroke="#232A36" strokeDasharray="3 3" />
                <XAxis
                  dataKey="range"
                  stroke="#8B95A5"
                  tick={{ fontSize: 10, fill: "#8B95A5" }}
                />
                <YAxis
                  allowDecimals={false}
                  stroke="#8B95A5"
                  tick={{ fontSize: 11, fill: "#8B95A5" }}
                />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <Bar
                  dataKey="count"
                  name="Objects"
                  fill="#FF5A1F"
                  radius={[4, 4, 0, 0]}
                  isAnimationActive={false}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Detection Event Log Table */}
      <div className="console-panel overflow-hidden">
        <div className="flex items-center justify-between border-b border-hairline px-4 py-3">
          <h3 className="text-sm font-semibold text-ink">
            Live detection event log
          </h3>
          <span className="font-mono text-xs text-ink-muted tabular-nums">
            {recentEvents.length} recent events
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-hairline bg-input text-ink-muted">
                <th className="px-4 py-2.5 font-medium">Timestamp</th>
                <th className="px-4 py-2.5 font-medium">Feed</th>
                <th className="px-4 py-2.5 font-medium">Top class</th>
                <th className="px-4 py-2.5 font-medium">Objects</th>
                <th className="px-4 py-2.5 font-medium">Latency</th>
                <th className="px-4 py-2.5 font-medium">ROI alerts</th>
                <th className="px-4 py-2.5 font-medium">Engine</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-hairline font-mono tabular-nums">
              {recentEvents.length === 0 ? (
                <tr>
                  <td
                    colSpan={7}
                    className="px-4 py-6 text-center text-ink-muted"
                  >
                    No frames recorded yet. Start playback or click Analyze frame.
                  </td>
                </tr>
              ) : (
                recentEvents.map((ev) => (
                  <tr key={ev.id} className="hover:bg-elevated/40">
                    <td className="px-4 py-2.5 text-ink-secondary">
                      {ev.timestampIso.slice(11, 19)} UTC (t=
                      {ev.timestampSec.toFixed(1)}s)
                    </td>
                    <td className="px-4 py-2.5 font-sans text-ink">
                      {ev.feedName}
                    </td>
                    <td className="px-4 py-2.5 text-ink">
                      {ev.topLabel}{" "}
                      {ev.topScore > 0 ? (
                        <span className="text-live">
                          {(ev.topScore * 100).toFixed(0)}%
                        </span>
                      ) : null}
                    </td>
                    <td className="px-4 py-2.5 text-ink">{ev.totalObjects}</td>
                    <td className="px-4 py-2.5 text-sky">{ev.latencyMs} ms</td>
                    <td className="px-4 py-2.5">
                      {ev.roiIntrusions > 0 ? (
                        <span className="inline-flex items-center gap-1 text-warn">
                          <ShieldAlert className="h-3.5 w-3.5" />
                          {ev.roiIntrusions}
                        </span>
                      ) : (
                        <span className="text-ink-muted">0</span>
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-ink-secondary">
                      {ev.engine === "workers-ai-detr-resnet-50"
                        ? "Workers AI"
                        : "Fallback"}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
