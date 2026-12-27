import { describe, expect, it } from "vitest";
import {
  getAllFeeds,
  getFeedById,
  getFeedCatalog,
  probeFeedUpstream,
  registerCustomFeed,
} from "../src/server/catalog.server";
import {
  applyYoloNms,
  assignTrackIds,
  computeIoU,
  decodeBase64Image,
  isSupportedImageBytes,
  normalizeBox,
  runEdgeObjectDetection,
} from "../src/server/detection.server";
import {
  isPrivateOrUnsafeHost,
  sanitizeHeaderToken,
  validateSafeHttpsUrl,
} from "../src/server/security.server";
import {
  getKpiSnapshot,
  recordDetectionTelemetry,
  resetTelemetry,
} from "../src/server/telemetry.server";
import type { DetectFrameResult } from "../src/contracts/vision";

function makeValidJpegBase64(size = 128): string {
  const buf = Buffer.alloc(size, 0x11);
  buf[0] = 0xff;
  buf[1] = 0xd8;
  buf[2] = 0xff;
  buf[3] = 0xe0;
  return `data:image/jpeg;base64,${buf.toString("base64")}`;
}

describe("Security & SSRF guardrails", () => {
  it("blocks private, loopback, and non-HTTPS URLs", () => {
    expect(isPrivateOrUnsafeHost("localhost")).toBe(true);
    expect(isPrivateOrUnsafeHost("127.0.0.1")).toBe(true);
    expect(isPrivateOrUnsafeHost("169.254.169.254")).toBe(true);
    expect(isPrivateOrUnsafeHost("10.0.0.5")).toBe(true);
    expect(isPrivateOrUnsafeHost("192.168.1.10")).toBe(true);
    expect(isPrivateOrUnsafeHost("raw.githubusercontent.com")).toBe(false);

    expect(
      validateSafeHttpsUrl("http://raw.githubusercontent.com/a/b.mp4").ok,
    ).toBe(false);
    expect(
      validateSafeHttpsUrl("https://127.0.0.1/secret.mp4").ok,
    ).toBe(false);
    expect(
      validateSafeHttpsUrl("https://user:pass@example.com/stream.mp4").ok,
    ).toBe(false);
    expect(
      validateSafeHttpsUrl("https://evil.example.com/file.mp4", {
        strictAllowlist: true,
      }).ok,
    ).toBe(false);
    expect(
      validateSafeHttpsUrl(
        "https://raw.githubusercontent.com/intel-iot-devkit/sample-videos/master/car-detection.mp4",
        { strictAllowlist: true },
      ).ok,
    ).toBe(true);
  });

  it("sanitizes header tokens against CRLF injection", () => {
    expect(sanitizeHeaderToken("bytes=0-1024")).toBe("bytes=0-1024");
    expect(sanitizeHeaderToken("bytes=0-10\r\nX-Injected: 1")).toBeNull();
    expect(sanitizeHeaderToken("")).toBeNull();
  });

  it("validates image magic bytes and rejects non-image payloads", async () => {
    const jpegBytes = decodeBase64Image(makeValidJpegBase64());
    expect(isSupportedImageBytes(jpegBytes)).toBe(true);

    const fakeText = Buffer.from(
      "<html>not a real image payload at all - malicious text</html>",
    ).toString("base64");
    expect(isSupportedImageBytes(decodeBase64Image(fakeText))).toBe(false);

    await expect(
      runEdgeObjectDetection({
        feedId: "intel-car-detection",
        imageBase64: fakeText,
        frameWidth: 640,
        frameHeight: 360,
        timestampSec: 0,
        confidenceThreshold: 0.35,
        iouThreshold: 0.45,
      }),
    ).rejects.toThrow(/valid JPEG, PNG, or WebP/i);
  });
});

describe("YOLO NMS, IoU, tracking, and ROI zone logic", () => {
  it("computes accurate IoU for overlapping and disjoint boxes", () => {
    const a = { xmin: 0.1, ymin: 0.1, xmax: 0.5, ymax: 0.5 };
    const identical = { xmin: 0.1, ymin: 0.1, xmax: 0.5, ymax: 0.5 };
    const disjoint = { xmin: 0.6, ymin: 0.6, xmax: 0.9, ymax: 0.9 };
    expect(computeIoU(a, identical)).toBeCloseTo(1, 5);
    expect(computeIoU(a, disjoint)).toBe(0);
  });

  it("normalizes pixel boxes to [0..1] coordinates", () => {
    const norm = normalizeBox(
      { xmin: 160, ymin: 90, xmax: 480, ymax: 270 },
      640,
      360,
    );
    expect(norm).toEqual({ xmin: 0.25, ymin: 0.25, xmax: 0.75, ymax: 0.75 });
  });

  it("suppresses overlapping same-class detections and respects class filters", () => {
    const candidates = [
      {
        label: "car",
        score: 0.95,
        box: { xmin: 0.1, ymin: 0.2, xmax: 0.4, ymax: 0.5 },
      },
      {
        label: "car",
        score: 0.82,
        box: { xmin: 0.12, ymin: 0.21, xmax: 0.41, ymax: 0.51 },
      },
      {
        label: "person",
        score: 0.88,
        box: { xmin: 0.11, ymin: 0.2, xmax: 0.4, ymax: 0.5 },
      },
      {
        label: "bicycle",
        score: 0.2,
        box: { xmin: 0.6, ymin: 0.6, xmax: 0.8, ymax: 0.8 },
      },
    ];

    const { kept, suppressedCount } = applyYoloNms(candidates, 0.35, 0.45);
    expect(suppressedCount).toBe(1);
    expect(kept.map((d) => d.label)).toEqual(["car", "person"]);

    const onlyPeople = applyYoloNms(candidates, 0.35, 0.45, ["person"]);
    expect(onlyPeople.kept.map((d) => d.label)).toEqual(["person"]);
  });

  it("maintains persistent centroid track IDs across adjacent frames and flags ROI intrusions", () => {
    const roi = {
      id: "zone-1",
      label: "Perimeter",
      xmin: 0.2,
      ymin: 0.2,
      xmax: 0.8,
      ymax: 0.8,
    };

    const frame1 = assignTrackIds(
      "track-test-feed",
      [
        {
          label: "person",
          score: 0.91,
          box: { xmin: 0.4, ymin: 0.4, xmax: 0.5, ymax: 0.6 },
        },
        {
          label: "car",
          score: 0.94,
          box: { xmin: 0.02, ymin: 0.02, xmax: 0.12, ymax: 0.12 },
        },
      ],
      roi,
    );

    expect(frame1[0]?.inRoiZone).toBe(true);
    expect(frame1[1]?.inRoiZone).toBe(false);

    const frame2 = assignTrackIds(
      "track-test-feed",
      [
        {
          label: "person",
          score: 0.92,
          box: { xmin: 0.42, ymin: 0.41, xmax: 0.52, ymax: 0.61 },
        },
      ],
      roi,
    );

    expect(frame2[0]?.trackId).toBe(frame1[0]?.trackId);
  });
});

describe("Intel IoT DevKit catalog & live upstream feed verification", () => {
  it("lists curated Intel feeds and registers validated custom RTSP feeds", async () => {
    const catalog = await getFeedCatalog();
    expect(catalog.feeds.length).toBeGreaterThanOrEqual(7);
    expect(catalog.referenceRepoUrl).toContain("intel-iot-devkit/sample-videos");

    const custom = registerCustomFeed({
      name: "Dock Gate 4",
      location: "Warehouse North",
      category: "industrial",
      rtspIngestUri: "rtsp://10.20.30.40:554/stream1",
    });
    expect(custom.isCustom).toBe(true);
    expect(getFeedById(custom.id)?.name).toBe("Dock Gate 4");
    expect(getAllFeeds().some((f) => f.id === custom.id)).toBe(true);
  });

  it("verifies ALL 7 Intel IoT DevKit reference feeds are reachable over HTTPS with byte-range support", async () => {
    const builtinIds = [
      "intel-person-bicycle-car",
      "intel-car-detection",
      "intel-people-detection",
      "intel-store-aisle",
      "intel-worker-zone",
      "intel-bottle-detection",
      "intel-one-by-one-person",
    ];

    const results = await Promise.all(builtinIds.map((id) => probeFeedUpstream(id)));
    for (const probe of results) {
      expect(probe.reachable, `${probe.feedId}: ${probe.error ?? ""}`).toBe(true);
      expect(probe.httpStatus).toBe(200);
      expect(probe.acceptsRanges).toBe(true);
      expect(probe.contentLengthBytes).toBeGreaterThan(100_000);
    }
  }, 20_000);
});

describe("Telemetry aggregation & edge detection fallback", () => {
  it("records detections, computes KPIs, and resets cleanly per feed", () => {
    resetTelemetry();
    const sampleResult: DetectFrameResult = {
      frameId: "frame-1",
      feedId: "intel-person-bicycle-car",
      timestampIso: new Date().toISOString(),
      timestampSec: 4.2,
      inferenceMs: 118,
      postprocessMs: 2.4,
      totalMs: 120.4,
      engine: "workers-ai-detr-resnet-50",
      modelLabel: "Cloudflare Workers AI · DETR-ResNet-50 + YOLO NMS",
      detections: [
        {
          id: "d1",
          trackId: "TRK-001",
          label: "car",
          score: 0.96,
          box: { xmin: 0.1, ymin: 0.2, xmax: 0.4, ymax: 0.6 },
          inRoiZone: true,
          areaRatio: 0.12,
        },
        {
          id: "d2",
          trackId: "TRK-002",
          label: "person",
          score: 0.87,
          box: { xmin: 0.5, ymin: 0.3, xmax: 0.6, ymax: 0.7 },
          inRoiZone: false,
          areaRatio: 0.04,
        },
      ],
      suppressedByNms: 1,
      roiIntrusionCount: 1,
      classCounts: { car: 1, person: 1 },
      averageConfidence: 0.915,
    };

    recordDetectionTelemetry(sampleResult);
    const snapshot = getKpiSnapshot("intel-person-bicycle-car");
    expect(snapshot.summary.totalFramesAnalyzed).toBe(1);
    expect(snapshot.summary.totalDetections).toBe(2);
    expect(snapshot.summary.roiIntrusionEvents).toBe(1);
    expect(snapshot.summary.p95LatencyMs).toBe(120.4);
    expect(snapshot.classDistribution.length).toBe(2);
    expect(snapshot.recentEvents[0]?.topLabel).toBe("car");

    const afterReset = resetTelemetry("intel-person-bicycle-car");
    expect(afterReset.summary.totalFramesAnalyzed).toBe(0);
  });

  it("handles missing Workers AI binding gracefully during offline unit tests", async () => {
    resetTelemetry();
    const result = await runEdgeObjectDetection({
      feedId: "intel-car-detection",
      imageBase64: makeValidJpegBase64(),
      frameWidth: 640,
      frameHeight: 360,
      timestampSec: 1.5,
      confidenceThreshold: 0.35,
      iouThreshold: 0.45,
    });
    expect(result.engine).toBe("edge-cv-fallback");
    expect(result.warning).toBeTruthy();
    expect(result.detections).toEqual([]);
  });
});
