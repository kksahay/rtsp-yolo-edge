import type {
  ClassDistributionItem,
  DetectFrameResult,
  DetectionEventLog,
  KpiDashboardSnapshot,
  KpiTimePoint,
} from "~/contracts/vision";
import { getFeedById } from "./catalog.server";

interface TelemetryRecord {
  result: DetectFrameResult;
  feedName: string;
}

const MAX_RECORDS = 180;
const records: TelemetryRecord[] = [];

export function recordDetectionTelemetry(result: DetectFrameResult): void {
  const feedName = getFeedById(result.feedId)?.name ?? result.feedId;
  records.push({ result, feedName });
  if (records.length > MAX_RECORDS) {
    records.splice(0, records.length - MAX_RECORDS);
  }
}

function percentile(values: number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(
    sorted.length - 1,
    Math.max(0, Math.ceil((p / 100) * sorted.length) - 1),
  );
  return Math.round(sorted[idx] * 10) / 10;
}

export function getKpiSnapshot(feedId?: string): KpiDashboardSnapshot {
  const filtered = feedId
    ? records.filter((r) => r.result.feedId === feedId)
    : records;

  const totalFramesAnalyzed = filtered.length;
  let totalDetections = 0;
  let scoreSum = 0;
  let scoreCount = 0;
  let roiIntrusionEvents = 0;
  let nmsSuppressedTotal = 0;
  let workersAiLiveFrames = 0;

  const latencies: number[] = [];
  const classStats = new Map<string, { count: number; scoreSum: number }>();
  const buckets = [
    { range: "0.35–0.50", min: 0.35, max: 0.5, count: 0 },
    { range: "0.50–0.65", min: 0.5, max: 0.65, count: 0 },
    { range: "0.65–0.80", min: 0.65, max: 0.8, count: 0 },
    { range: "0.80–0.90", min: 0.8, max: 0.9, count: 0 },
    { range: "0.90–1.00", min: 0.9, max: 1.01, count: 0 },
  ];

  for (const { result } of filtered) {
    totalDetections += result.detections.length;
    roiIntrusionEvents += result.roiIntrusionCount;
    nmsSuppressedTotal += result.suppressedByNms;
    latencies.push(result.totalMs);
    if (result.engine === "workers-ai-detr-resnet-50") {
      workersAiLiveFrames += 1;
    }

    for (const det of result.detections) {
      scoreSum += det.score;
      scoreCount += 1;
      const prev = classStats.get(det.label) ?? { count: 0, scoreSum: 0 };
      prev.count += 1;
      prev.scoreSum += det.score;
      classStats.set(det.label, prev);

      for (const b of buckets) {
        if (det.score >= b.min && det.score < b.max) {
          b.count += 1;
          break;
        }
      }
    }
  }

  const lastRecord = filtered[filtered.length - 1];
  const activeObjectsLastFrame = lastRecord
    ? lastRecord.result.detections.length
    : 0;
  const meanConfidence =
    scoreCount > 0 ? Math.round((scoreSum / scoreCount) * 1000) / 1000 : 0;

  const p50LatencyMs = percentile(latencies, 50);
  const p95LatencyMs = percentile(latencies, 95);

  let effectiveScanFps = 0;
  if (filtered.length >= 2) {
    const firstTs = Date.parse(filtered[0].result.timestampIso);
    const lastTs = Date.parse(filtered[filtered.length - 1].result.timestampIso);
    const spanSec = Math.max(1, (lastTs - firstTs) / 1000);
    effectiveScanFps = Math.round((filtered.length / spanSec) * 100) / 100;
  } else if (p50LatencyMs > 0) {
    effectiveScanFps = Math.round((1000 / Math.max(50, p50LatencyMs)) * 10) / 10;
  }

  const timeSeries: KpiTimePoint[] = filtered.slice(-30).map(({ result }) => {
    const d = new Date(result.timestampIso);
    const hh = String(d.getUTCHours()).padStart(2, "0");
    const mm = String(d.getUTCMinutes()).padStart(2, "0");
    const ss = String(d.getUTCSeconds()).padStart(2, "0");
    return {
      bucket: `${hh}:${mm}:${ss}`,
      timestampIso: result.timestampIso,
      detections: result.detections.length,
      avgConfidence: result.averageConfidence,
      latencyMs: Math.round(result.totalMs),
      roiIntrusions: result.roiIntrusionCount,
    };
  });

  const classDistribution: ClassDistributionItem[] = Array.from(
    classStats.entries(),
  )
    .map(([label, stats]) => ({
      label,
      count: stats.count,
      sharePercent:
        totalDetections > 0
          ? Math.round((stats.count / totalDetections) * 1000) / 10
          : 0,
      avgConfidence:
        stats.count > 0
          ? Math.round((stats.scoreSum / stats.count) * 1000) / 1000
          : 0,
    }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 10);

  const recentEvents: DetectionEventLog[] = filtered
    .slice(-20)
    .reverse()
    .map(({ result, feedName }) => {
      const top = [...result.detections].sort((a, b) => b.score - a.score)[0];
      return {
        id: result.frameId,
        feedId: result.feedId,
        feedName,
        timestampIso: result.timestampIso,
        timestampSec: result.timestampSec,
        totalObjects: result.detections.length,
        topLabel: top?.label ?? "none",
        topScore: top?.score ?? 0,
        latencyMs: Math.round(result.totalMs),
        roiIntrusions: result.roiIntrusionCount,
        engine: result.engine,
      };
    });

  return {
    generatedAtIso: new Date().toISOString(),
    activeFeedId: feedId ?? null,
    summary: {
      totalFramesAnalyzed,
      totalDetections,
      activeObjectsLastFrame,
      meanConfidence,
      p50LatencyMs,
      p95LatencyMs,
      effectiveScanFps,
      roiIntrusionEvents,
      nmsSuppressedTotal,
      workersAiLiveFrames,
    },
    timeSeries,
    classDistribution,
    confidenceBuckets: buckets.map(({ range, count }) => ({ range, count })),
    recentEvents,
  };
}

export function resetTelemetry(feedId?: string): KpiDashboardSnapshot {
  if (!feedId) {
    records.length = 0;
  } else {
    for (let i = records.length - 1; i >= 0; i--) {
      if (records[i].result.feedId === feedId) {
        records.splice(i, 1);
      }
    }
  }
  return getKpiSnapshot(feedId);
}
