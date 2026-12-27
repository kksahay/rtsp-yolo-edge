import type {
  BoundingBox,
  DetectFrameInput,
  DetectFrameResult,
  DetectionItem,
  RoiZone,
} from "~/contracts/vision";
import { EDGE_MODEL_ID, EDGE_MODEL_LABEL } from "./catalog.server";
import { recordDetectionTelemetry } from "./telemetry.server";

export interface RawDetection {
  label: string;
  score: number;
  box: BoundingBox;
}

interface TrackedCentroid {
  trackId: string;
  label: string;
  cx: number;
  cy: number;
  lastSeenMs: number;
}

const feedTrackers = new Map<string, TrackedCentroid[]>();
let trackSeq = 1;

const MAX_IMAGE_BYTES = 1_500_000;

export function isSupportedImageBytes(bytes: Uint8Array): boolean {
  if (bytes.length < 12) return false;
  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return true;
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  ) {
    return true;
  }
  // WebP: RIFF....WEBP
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return true;
  }
  return false;
}

export function decodeBase64Image(input: string): Uint8Array {
  const commaIdx = input.indexOf(",");
  const raw = commaIdx >= 0 ? input.slice(commaIdx + 1) : input;
  const clean = raw.replace(/\s+/g, "");
  const binary = atob(clean);
  if (binary.length > MAX_IMAGE_BYTES) {
    throw new Error(
      `Image payload (${binary.length} bytes) exceeds ${MAX_IMAGE_BYTES} byte edge safety cap`,
    );
  }
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function computeIoU(a: BoundingBox, b: BoundingBox): number {
  const interXmin = Math.max(a.xmin, b.xmin);
  const interYmin = Math.max(a.ymin, b.ymin);
  const interXmax = Math.min(a.xmax, b.xmax);
  const interYmax = Math.min(a.ymax, b.ymax);

  const interW = Math.max(0, interXmax - interXmin);
  const interH = Math.max(0, interYmax - interYmin);
  const interArea = interW * interH;
  if (interArea <= 0) return 0;

  const areaA = Math.max(0, a.xmax - a.xmin) * Math.max(0, a.ymax - a.ymin);
  const areaB = Math.max(0, b.xmax - b.xmin) * Math.max(0, b.ymax - b.ymin);
  const union = areaA + areaB - interArea;
  return union > 0 ? interArea / union : 0;
}

export function normalizeBox(
  box: { xmin: number; ymin: number; xmax: number; ymax: number },
  frameWidth: number,
  frameHeight: number,
): BoundingBox {
  // DETR on Workers AI returns pixel coordinates; handle both pixel and normalized [0..1]
  const looksPixel =
    box.xmax > 1.5 || box.ymax > 1.5 || box.xmin > 1.5 || box.ymin > 1.5;
  const w = looksPixel ? Math.max(1, frameWidth) : 1;
  const h = looksPixel ? Math.max(1, frameHeight) : 1;

  const xmin = Math.min(1, Math.max(0, box.xmin / w));
  const ymin = Math.min(1, Math.max(0, box.ymin / h));
  const xmax = Math.min(1, Math.max(xmin, box.xmax / w));
  const ymax = Math.min(1, Math.max(ymin, box.ymax / h));

  return {
    xmin: Math.round(xmin * 10000) / 10000,
    ymin: Math.round(ymin * 10000) / 10000,
    xmax: Math.round(xmax * 10000) / 10000,
    ymax: Math.round(ymax * 10000) / 10000,
  };
}

/**
 * Class-aware YOLO-style Non-Maximum Suppression (NMS)
 */
export function applyYoloNms(
  candidates: RawDetection[],
  confidenceThreshold: number,
  iouThreshold: number,
  enabledClasses?: string[],
): { kept: RawDetection[]; suppressedCount: number } {
  const allowedSet =
    enabledClasses && enabledClasses.length > 0
      ? new Set(enabledClasses.map((c) => c.toLowerCase()))
      : null;

  const filtered = candidates
    .filter((c) => c.score >= confidenceThreshold)
    .filter((c) => !allowedSet || allowedSet.has(c.label.toLowerCase()))
    .sort((a, b) => b.score - a.score);

  const kept: RawDetection[] = [];
  let suppressedCount = 0;

  for (const candidate of filtered) {
    let suppressed = false;
    for (const existing of kept) {
      if (
        existing.label.toLowerCase() === candidate.label.toLowerCase() &&
        computeIoU(existing.box, candidate.box) >= iouThreshold
      ) {
        suppressed = true;
        suppressedCount += 1;
        break;
      }
    }
    if (!suppressed) {
      kept.push(candidate);
    }
  }

  return { kept, suppressedCount };
}

function isBoxInRoi(box: BoundingBox, roi?: RoiZone): boolean {
  if (!roi) return false;
  const cx = (box.xmin + box.xmax) / 2;
  const cy = (box.ymin + box.ymax) / 2;
  return cx >= roi.xmin && cx <= roi.xmax && cy >= roi.ymin && cy <= roi.ymax;
}

export function assignTrackIds(
  feedId: string,
  detections: RawDetection[],
  roi?: RoiZone,
): DetectionItem[] {
  const now = Date.now();
  const prev = (feedTrackers.get(feedId) ?? []).filter(
    (t) => now - t.lastSeenMs < 15_000,
  );
  const usedPrev = new Set<string>();
  const nextTracks: TrackedCentroid[] = [];

  const items: DetectionItem[] = detections.map((det) => {
    const cx = (det.box.xmin + det.box.xmax) / 2;
    const cy = (det.box.ymin + det.box.ymax) / 2;

    let bestMatch: TrackedCentroid | null = null;
    let bestDist = 0.14; // normalized frame distance threshold

    for (const candidate of prev) {
      if (usedPrev.has(candidate.trackId)) continue;
      if (candidate.label !== det.label) continue;
      const dist = Math.hypot(candidate.cx - cx, candidate.cy - cy);
      if (dist < bestDist) {
        bestDist = dist;
        bestMatch = candidate;
      }
    }

    const trackId = bestMatch
      ? bestMatch.trackId
      : `TRK-${String(trackSeq++).padStart(3, "0")}`;

    if (bestMatch) {
      usedPrev.add(bestMatch.trackId);
    }

    nextTracks.push({ trackId, label: det.label, cx, cy, lastSeenMs: now });

    const areaRatio = Math.min(
      1,
      Math.max(0, (det.box.xmax - det.box.xmin) * (det.box.ymax - det.box.ymin)),
    );

    return {
      id: crypto.randomUUID(),
      trackId,
      label: det.label,
      score: Math.round(det.score * 1000) / 1000,
      box: det.box,
      inRoiZone: isBoxInRoi(det.box, roi),
      areaRatio: Math.round(areaRatio * 10000) / 10000,
    };
  });

  feedTrackers.set(feedId, nextTracks.slice(0, 64));
  return items;
}

interface WorkersAiDetrBox {
  xmin: number;
  ymin: number;
  xmax: number;
  ymax: number;
}

interface WorkersAiDetrItem {
  label?: string;
  score?: number;
  box?: WorkersAiDetrBox;
}

export async function runEdgeObjectDetection(
  input: DetectFrameInput,
): Promise<DetectFrameResult> {
  const totalStart = performance.now();
  const imageBytes = decodeBase64Image(input.imageBase64);

  if (imageBytes.length < 32 || !isSupportedImageBytes(imageBytes)) {
    throw new Error(
      "Frame payload must be a valid JPEG, PNG, or WebP image buffer",
    );
  }

  let rawDetections: RawDetection[] = [];
  let engine: DetectFrameResult["engine"] = "workers-ai-detr-resnet-50";
  let warning: string | undefined;

  const inferenceStart = performance.now();
  try {
    const { env } = await import("cloudflare:workers");
    const aiBinding = (env as Record<string, unknown> | undefined)?.AI as
      | {
          run: (
            model: string,
            payload: { image: number[] },
          ) => Promise<WorkersAiDetrItem[]>;
        }
      | undefined;

    if (!aiBinding || typeof aiBinding.run !== "function") {
      throw new Error("Cloudflare Workers AI binding (env.AI) is not bound in this runtime");
    }

    const aiResponse = await aiBinding.run(EDGE_MODEL_ID, {
      image: Array.from(imageBytes),
    });

    if (Array.isArray(aiResponse)) {
      rawDetections = aiResponse
        .filter(
          (item): item is Required<WorkersAiDetrItem> =>
            typeof item?.label === "string" &&
            typeof item?.score === "number" &&
            item?.box !== undefined,
        )
        .map((item) => ({
          label: item.label.toLowerCase(),
          score: Math.min(1, Math.max(0, item.score)),
          box: normalizeBox(item.box, input.frameWidth, input.frameHeight),
        }));
    }
  } catch (err) {
    engine = "edge-cv-fallback";
    warning =
      err instanceof Error
        ? `Workers AI unavailable in current session (${err.message}); returning zero-hallucination fallback response.`
        : "Workers AI unavailable in current session.";
    rawDetections = [];
  }
  const inferenceMs = Math.round((performance.now() - inferenceStart) * 10) / 10;

  const postStart = performance.now();
  const { kept, suppressedCount } = applyYoloNms(
    rawDetections,
    input.confidenceThreshold,
    input.iouThreshold,
    input.enabledClasses,
  );
  const detections = assignTrackIds(input.feedId, kept, input.roiZone);

  const classCounts: Record<string, number> = {};
  let scoreTotal = 0;
  let roiIntrusionCount = 0;

  for (const det of detections) {
    classCounts[det.label] = (classCounts[det.label] ?? 0) + 1;
    scoreTotal += det.score;
    if (det.inRoiZone) roiIntrusionCount += 1;
  }

  const postprocessMs = Math.round((performance.now() - postStart) * 10) / 10;
  const totalMs = Math.round((performance.now() - totalStart) * 10) / 10;

  const result: DetectFrameResult = {
    frameId: crypto.randomUUID(),
    feedId: input.feedId,
    timestampIso: new Date().toISOString(),
    timestampSec: Math.round(input.timestampSec * 100) / 100,
    inferenceMs,
    postprocessMs,
    totalMs,
    engine,
    modelLabel:
      engine === "workers-ai-detr-resnet-50"
        ? EDGE_MODEL_LABEL
        : "Edge Fallback (Workers AI Offline)",
    detections,
    suppressedByNms: suppressedCount,
    roiIntrusionCount,
    classCounts,
    averageConfidence:
      detections.length > 0
        ? Math.round((scoreTotal / detections.length) * 1000) / 1000
        : 0,
    warning,
  };

  recordDetectionTelemetry(result);
  console.log(
    JSON.stringify({
      event: "edge_frame_detected",
      feedId: result.feedId,
      engine: result.engine,
      detections: result.detections.length,
      suppressedByNms: result.suppressedByNms,
      roiIntrusionCount: result.roiIntrusionCount,
      inferenceMs: result.inferenceMs,
      totalMs: result.totalMs,
    }),
  );
  return result;
}
