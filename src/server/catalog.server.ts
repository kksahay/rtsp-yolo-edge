import type {
  FeedCatalogResponse,
  ProbeFeedResult,
  RegisterCustomFeedInput,
  VideoFeed,
} from "~/contracts/vision";
import { validateSafeHttpsUrl } from "./security.server";

export const INTEL_REPO_URL = "https://github.com/intel-iot-devkit/sample-videos";
export const EDGE_MODEL_ID = "@cf/facebook/detr-resnet-50";
export const EDGE_MODEL_LABEL = "Cloudflare Workers AI (DETR-ResNet-50 + YOLO NMS)";

const INTEL_BASE =
  "https://raw.githubusercontent.com/intel-iot-devkit/sample-videos/master";

const BUILTIN_INTEL_FEEDS: VideoFeed[] = [
  {
    id: "intel-person-bicycle-car",
    name: "Urban Street Intersection",
    location: "Intel Sample CAM-01",
    category: "traffic",
    protocol: "intel-sample-mp4",
    rtspIngestUri: "rtsp://edge-bridge.local:8554/intel/person-bicycle-car",
    upstreamUrl: `${INTEL_BASE}/person-bicycle-car-detection.mp4`,
    playbackUrl: "/api/feed/intel-person-bicycle-car",
    resolution: "768x432",
    fps: 12,
    fileSizeBytes: 6_031_199,
    expectedClasses: ["person", "bicycle", "car"],
    description:
      "Mixed urban intersection reference stream featuring pedestrians, cyclists, and passenger cars.",
    isCustom: false,
    status: "online",
  },
  {
    id: "intel-car-detection",
    name: "Highway Arterial Vehicles",
    location: "Intel Sample CAM-02",
    category: "traffic",
    protocol: "intel-sample-mp4",
    rtspIngestUri: "rtsp://edge-bridge.local:8554/intel/car-detection",
    upstreamUrl: `${INTEL_BASE}/car-detection.mp4`,
    playbackUrl: "/api/feed/intel-car-detection",
    resolution: "768x432",
    fps: 12,
    fileSizeBytes: 2_811_553,
    expectedClasses: ["car", "truck", "bus"],
    description:
      "Continuous roadway vehicle stream for multi-lane traffic counting and throughput KPIs.",
    isCustom: false,
    status: "online",
  },
  {
    id: "intel-people-detection",
    name: "Transit Concourse Footfall",
    location: "Intel Sample CAM-03",
    category: "pedestrian",
    protocol: "intel-sample-mp4",
    rtspIngestUri: "rtsp://edge-bridge.local:8554/intel/people-detection",
    upstreamUrl: `${INTEL_BASE}/people-detection.mp4`,
    playbackUrl: "/api/feed/intel-people-detection",
    resolution: "768x432",
    fps: 12,
    fileSizeBytes: 5_482_579,
    expectedClasses: ["person", "backpack", "handbag"],
    description:
      "Overhead corridor pedestrian flow stream for crowd density and dwell-time metrics.",
    isCustom: false,
    status: "online",
  },
  {
    id: "intel-store-aisle",
    name: "Retail Aisle Analytics",
    location: "Intel Sample CAM-04",
    category: "retail",
    protocol: "intel-sample-mp4",
    rtspIngestUri: "rtsp://edge-bridge.local:8554/intel/store-aisle",
    upstreamUrl: `${INTEL_BASE}/store-aisle-detection.mp4`,
    playbackUrl: "/api/feed/intel-store-aisle",
    resolution: "768x432",
    fps: 12,
    fileSizeBytes: 9_214_573,
    expectedClasses: ["person", "bottle", "handbag"],
    description:
      "Retail aisle surveillance feed tracking shopper presence and zone occupancy.",
    isCustom: false,
    status: "online",
  },
  {
    id: "intel-worker-zone",
    name: "Industrial Safety Zone",
    location: "Intel Sample CAM-05",
    category: "industrial",
    protocol: "intel-sample-mp4",
    rtspIngestUri: "rtsp://edge-bridge.local:8554/intel/worker-zone",
    upstreamUrl: `${INTEL_BASE}/worker-zone-detection.mp4`,
    playbackUrl: "/api/feed/intel-worker-zone",
    resolution: "1280x720",
    fps: 15,
    fileSizeBytes: 12_596_893,
    expectedClasses: ["person", "chair", "laptop"],
    description:
      "Assembly floor safety zone stream for ROI perimeter intrusion detection and alerts.",
    isCustom: false,
    status: "online",
  },
  {
    id: "intel-bottle-detection",
    name: "Conveyor Bottle Inspection",
    location: "Intel Sample CAM-06",
    category: "manufacturing",
    protocol: "intel-sample-mp4",
    rtspIngestUri: "rtsp://edge-bridge.local:8554/intel/bottle-detection",
    upstreamUrl: `${INTEL_BASE}/bottle-detection.mp4`,
    playbackUrl: "/api/feed/intel-bottle-detection",
    resolution: "640x480",
    fps: 15,
    fileSizeBytes: 504_961,
    expectedClasses: ["bottle", "cup"],
    description:
      "Ultra-compact high-speed manufacturing conveyor feed ideal for rapid edge inference.",
    isCustom: false,
    status: "online",
  },
  {
    id: "intel-one-by-one-person",
    name: "Entry Gate Turnstile",
    location: "Intel Sample CAM-07",
    category: "pedestrian",
    protocol: "intel-sample-mp4",
    rtspIngestUri: "rtsp://edge-bridge.local:8554/intel/one-by-one-person",
    upstreamUrl: `${INTEL_BASE}/one-by-one-person-detection.mp4`,
    playbackUrl: "/api/feed/intel-one-by-one-person",
    resolution: "768x432",
    fps: 12,
    fileSizeBytes: 3_291_918,
    expectedClasses: ["person"],
    description:
      "Sequential single-file entry checkpoint feed for doorway throughput verification.",
    isCustom: false,
    status: "online",
  },
];

// Ephemeral isolate registry for custom RTSP bridge definitions during a session
const customFeeds = new Map<string, VideoFeed>();

export async function isWorkersAiAvailable(): Promise<boolean> {
  try {
    const { env } = await import("cloudflare:workers");
    return Boolean(env && typeof (env as Record<string, unknown>).AI === "object");
  } catch {
    return false;
  }
}

export function getAllFeeds(): VideoFeed[] {
  return [...BUILTIN_INTEL_FEEDS, ...customFeeds.values()];
}

export function getFeedById(feedId: string): VideoFeed | undefined {
  return (
    BUILTIN_INTEL_FEEDS.find((f) => f.id === feedId) ?? customFeeds.get(feedId)
  );
}

export async function getFeedCatalog(): Promise<FeedCatalogResponse> {
  const workersAiBound = await isWorkersAiAvailable();
  return {
    feeds: getAllFeeds(),
    referenceRepoUrl: INTEL_REPO_URL,
    rtspBridgeNote:
      "Browsers and HTTP Workers cannot terminate raw UDP/TCP RTSP sockets directly. In production, bridge RTSP cameras via MediaMTX / Cloudflare Stream WHIP-WHEP / HTTPS MP4/HLS segments; here we stream verified Intel IoT DevKit reference feeds through our Range-enabled Worker proxy.",
    edgeModelName: EDGE_MODEL_LABEL,
    workersAiBound,
  };
}

export function registerCustomFeed(input: RegisterCustomFeedInput): VideoFeed {
  const slug = input.name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 32);
  const id = `custom-${slug || "cam"}-${crypto.randomUUID().slice(0, 6)}`;

  let upstreamUrl = `${INTEL_BASE}/person-bicycle-car-detection.mp4`;
  let playbackUrl = "/api/feed/intel-person-bicycle-car";
  let protocol: VideoFeed["protocol"] = "rtsp-bridge-mp4";

  if (input.httpBridgeUrl) {
    const check = validateSafeHttpsUrl(input.httpBridgeUrl, { strictAllowlist: false });
    if (!check.ok) {
      throw new Error(check.reason);
    }
    upstreamUrl = check.url.toString();
    playbackUrl = upstreamUrl;
    if (upstreamUrl.includes(".m3u8")) {
      protocol = "rtsp-bridge-hls";
    } else if (upstreamUrl.includes("mjpg") || upstreamUrl.includes("mjpeg")) {
      protocol = "rtsp-bridge-mjpeg";
    }
  }

  const feed: VideoFeed = {
    id,
    name: input.name,
    location: input.location,
    category: input.category,
    protocol,
    rtspIngestUri: input.rtspIngestUri,
    upstreamUrl,
    playbackUrl,
    resolution: "1280x720",
    fps: 15,
    fileSizeBytes: 0,
    expectedClasses: ["person", "car", "bicycle", "truck"],
    description: input.httpBridgeUrl
      ? `Custom RTSP bridge (${input.rtspIngestUri}) mapped to HTTPS playback gateway.`
      : `Custom RTSP descriptor (${input.rtspIngestUri}) using Intel Urban Street fallback stream while awaiting HTTP/WebRTC bridge.`,
    isCustom: true,
    status: "custom",
  };

  // Cap custom entries per isolate to avoid unbounded memory growth
  if (customFeeds.size >= 25) {
    const oldestKey = customFeeds.keys().next().value;
    if (oldestKey) customFeeds.delete(oldestKey);
  }
  customFeeds.set(id, feed);
  return feed;
}

export async function probeFeedUpstream(feedId: string): Promise<ProbeFeedResult> {
  const feed = getFeedById(feedId);
  const checkedAtIso = new Date().toISOString();
  if (!feed) {
    return {
      feedId,
      upstreamUrl: "",
      reachable: false,
      httpStatus: 404,
      latencyMs: 0,
      contentType: "unknown",
      contentLengthBytes: null,
      acceptsRanges: false,
      checkedAtIso,
      error: `Feed '${feedId}' not found`,
    };
  }

  const safety = validateSafeHttpsUrl(feed.upstreamUrl, {
    strictAllowlist: !feed.isCustom,
  });
  if (!safety.ok) {
    return {
      feedId,
      upstreamUrl: feed.upstreamUrl,
      reachable: false,
      httpStatus: 403,
      latencyMs: 0,
      contentType: "blocked",
      contentLengthBytes: null,
      acceptsRanges: false,
      checkedAtIso,
      error: safety.reason,
    };
  }

  const startedAt = performance.now();
  try {
    const response = await fetch(safety.url.toString(), {
      method: "HEAD",
      redirect: "follow",
    });
    const latencyMs = Math.round(performance.now() - startedAt);
    const contentLengthHeader = response.headers.get("content-length");
    const contentLengthBytes = contentLengthHeader
      ? Number.parseInt(contentLengthHeader, 10)
      : null;

    return {
      feedId,
      upstreamUrl: feed.upstreamUrl,
      reachable: response.ok,
      httpStatus: response.status,
      latencyMs,
      contentType: response.headers.get("content-type") ?? "video/mp4",
      contentLengthBytes: Number.isFinite(contentLengthBytes)
        ? contentLengthBytes
        : null,
      acceptsRanges:
        (response.headers.get("accept-ranges") ?? "").toLowerCase() === "bytes",
      checkedAtIso,
      error: response.ok ? undefined : `Upstream returned HTTP ${response.status}`,
    };
  } catch (err) {
    return {
      feedId,
      upstreamUrl: feed.upstreamUrl,
      reachable: false,
      httpStatus: 0,
      latencyMs: Math.round(performance.now() - startedAt),
      contentType: "error",
      contentLengthBytes: null,
      acceptsRanges: false,
      checkedAtIso,
      error: err instanceof Error ? err.message : "Failed to probe upstream feed",
    };
  }
}
