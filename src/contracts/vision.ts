import { z } from "zod";

export const FeedProtocolSchema = z.enum([
  "intel-sample-mp4",
  "rtsp-bridge-hls",
  "rtsp-bridge-mp4",
  "rtsp-bridge-mjpeg",
]);

export type FeedProtocol = z.infer<typeof FeedProtocolSchema>;

export const FeedCategorySchema = z.enum([
  "traffic",
  "pedestrian",
  "retail",
  "industrial",
  "manufacturing",
]);

export type FeedCategory = z.infer<typeof FeedCategorySchema>;

export const VideoFeedSchema = z.object({
  id: z.string().min(1).max(80),
  name: z.string().min(1).max(120),
  location: z.string().min(1).max(120),
  category: FeedCategorySchema,
  protocol: FeedProtocolSchema,
  /** Simulated RTSP ingest URI documented for edge bridge operators */
  rtspIngestUri: z.string(),
  /** Public upstream reference URL (e.g. Intel IoT DevKit sample-videos raw MP4) */
  upstreamUrl: z.string().url(),
  /** Same-origin CORS-safe stream URL served by our Worker proxy (/api/feed/:id) */
  playbackUrl: z.string(),
  resolution: z.string(),
  fps: z.number().positive(),
  fileSizeBytes: z.number().nonnegative(),
  expectedClasses: z.array(z.string()),
  description: z.string(),
  isCustom: z.boolean(),
  status: z.enum(["online", "degraded", "probing", "custom"]),
});

export type VideoFeed = z.infer<typeof VideoFeedSchema>;

export const BoundingBoxSchema = z.object({
  /** Normalized 0..1 coordinates relative to frame width & height */
  xmin: z.number().min(0).max(1),
  ymin: z.number().min(0).max(1),
  xmax: z.number().min(0).max(1),
  ymax: z.number().min(0).max(1),
});

export type BoundingBox = z.infer<typeof BoundingBoxSchema>;

export const RoiZoneSchema = z.object({
  id: z.string(),
  label: z.string(),
  xmin: z.number().min(0).max(1),
  ymin: z.number().min(0).max(1),
  xmax: z.number().min(0).max(1),
  ymax: z.number().min(0).max(1),
});

export type RoiZone = z.infer<typeof RoiZoneSchema>;

export const DetectionItemSchema = z.object({
  id: z.string(),
  trackId: z.string(),
  label: z.string(),
  score: z.number().min(0).max(1),
  box: BoundingBoxSchema,
  inRoiZone: z.boolean(),
  areaRatio: z.number().min(0).max(1),
});

export type DetectionItem = z.infer<typeof DetectionItemSchema>;

export const DetectFrameInputSchema = z.object({
  feedId: z.string().min(1).max(80),
  /** Base64-encoded JPEG frame (raw base64 or data:image/jpeg;base64,...) */
  imageBase64: z.string().min(64).max(2_500_000),
  frameWidth: z.number().int().min(64).max(4096),
  frameHeight: z.number().int().min(64).max(4096),
  timestampSec: z.number().min(0),
  confidenceThreshold: z.number().min(0.05).max(0.99).default(0.35),
  iouThreshold: z.number().min(0.1).max(0.95).default(0.45),
  enabledClasses: z.array(z.string()).optional(),
  roiZone: RoiZoneSchema.optional(),
});

export type DetectFrameInput = z.infer<typeof DetectFrameInputSchema>;

export const DetectFrameResultSchema = z.object({
  frameId: z.string(),
  feedId: z.string(),
  timestampIso: z.string(),
  timestampSec: z.number(),
  inferenceMs: z.number().nonnegative(),
  postprocessMs: z.number().nonnegative(),
  totalMs: z.number().nonnegative(),
  engine: z.enum(["workers-ai-detr-resnet-50", "edge-cv-fallback"]),
  modelLabel: z.string(),
  detections: z.array(DetectionItemSchema),
  suppressedByNms: z.number().int().nonnegative(),
  roiIntrusionCount: z.number().int().nonnegative(),
  classCounts: z.record(z.string(), z.number().int().nonnegative()),
  averageConfidence: z.number().min(0).max(1),
  warning: z.string().optional(),
});

export type DetectFrameResult = z.infer<typeof DetectFrameResultSchema>;

export const RegisterCustomFeedInputSchema = z.object({
  name: z.string().trim().min(2).max(80),
  location: z.string().trim().min(2).max(80),
  category: FeedCategorySchema.default("traffic"),
  rtspIngestUri: z
    .string()
    .trim()
    .min(7)
    .max(300)
    .refine(
      (val) =>
        val.startsWith("rtsp://") ||
        val.startsWith("rtsps://") ||
        val.startsWith("https://"),
      "Must start with rtsp://, rtsps://, or https://",
    ),
  httpBridgeUrl: z
    .string()
    .trim()
    .url()
    .refine(
      (val) => val.startsWith("https://"),
      "HTTP bridge stream must use HTTPS",
    )
    .optional(),
});

export type RegisterCustomFeedInput = z.infer<typeof RegisterCustomFeedInputSchema>;

export const ProbeFeedInputSchema = z.object({
  feedId: z.string().min(1).max(80),
});

export type ProbeFeedInput = z.infer<typeof ProbeFeedInputSchema>;

export const ProbeFeedResultSchema = z.object({
  feedId: z.string(),
  upstreamUrl: z.string(),
  reachable: z.boolean(),
  httpStatus: z.number().int(),
  latencyMs: z.number().nonnegative(),
  contentType: z.string(),
  contentLengthBytes: z.number().nonnegative().nullable(),
  acceptsRanges: z.boolean(),
  checkedAtIso: z.string(),
  error: z.string().optional(),
});

export type ProbeFeedResult = z.infer<typeof ProbeFeedResultSchema>;

export const KpiTimePointSchema = z.object({
  bucket: z.string(),
  timestampIso: z.string(),
  detections: z.number().int().nonnegative(),
  avgConfidence: z.number().min(0).max(1),
  latencyMs: z.number().nonnegative(),
  roiIntrusions: z.number().int().nonnegative(),
});

export type KpiTimePoint = z.infer<typeof KpiTimePointSchema>;

export const ClassDistributionItemSchema = z.object({
  label: z.string(),
  count: z.number().int().nonnegative(),
  sharePercent: z.number().min(0).max(100),
  avgConfidence: z.number().min(0).max(1),
});

export type ClassDistributionItem = z.infer<typeof ClassDistributionItemSchema>;

export const DetectionEventLogSchema = z.object({
  id: z.string(),
  feedId: z.string(),
  feedName: z.string(),
  timestampIso: z.string(),
  timestampSec: z.number(),
  totalObjects: z.number().int().nonnegative(),
  topLabel: z.string(),
  topScore: z.number().min(0).max(1),
  latencyMs: z.number().nonnegative(),
  roiIntrusions: z.number().int().nonnegative(),
  engine: z.enum(["workers-ai-detr-resnet-50", "edge-cv-fallback"]),
});

export type DetectionEventLog = z.infer<typeof DetectionEventLogSchema>;

export const KpiDashboardSnapshotSchema = z.object({
  generatedAtIso: z.string(),
  activeFeedId: z.string().nullable(),
  summary: z.object({
    totalFramesAnalyzed: z.number().int().nonnegative(),
    totalDetections: z.number().int().nonnegative(),
    activeObjectsLastFrame: z.number().int().nonnegative(),
    meanConfidence: z.number().min(0).max(1),
    p50LatencyMs: z.number().nonnegative(),
    p95LatencyMs: z.number().nonnegative(),
    effectiveScanFps: z.number().nonnegative(),
    roiIntrusionEvents: z.number().int().nonnegative(),
    nmsSuppressedTotal: z.number().int().nonnegative(),
    workersAiLiveFrames: z.number().int().nonnegative(),
  }),
  timeSeries: z.array(KpiTimePointSchema),
  classDistribution: z.array(ClassDistributionItemSchema),
  confidenceBuckets: z.array(
    z.object({
      range: z.string(),
      count: z.number().int().nonnegative(),
    }),
  ),
  recentEvents: z.array(DetectionEventLogSchema),
});

export type KpiDashboardSnapshot = z.infer<typeof KpiDashboardSnapshotSchema>;

export const FeedCatalogResponseSchema = z.object({
  feeds: z.array(VideoFeedSchema),
  referenceRepoUrl: z.string().url(),
  rtspBridgeNote: z.string(),
  edgeModelName: z.string(),
  workersAiBound: z.boolean(),
});

export type FeedCatalogResponse = z.infer<typeof FeedCatalogResponseSchema>;
