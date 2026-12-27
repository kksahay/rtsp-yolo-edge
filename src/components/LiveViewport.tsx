import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Crosshair,
  Pause,
  Play,
  Radio,
  Scan,
  ShieldAlert,
  Volume2,
  VolumeX,
} from "lucide-react";
import type {
  DetectFrameResult,
  DetectionItem,
  RoiZone,
  VideoFeed,
} from "~/contracts/vision";

export interface LiveViewportProps {
  feed: VideoFeed;
  confidenceThreshold: number;
  iouThreshold: number;
  enabledClasses: string[];
  roiEnabled: boolean;
  roiZone: RoiZone;
  scanIntervalMs: number | null;
  autoScan: boolean;
  onToggleAutoScan: () => void;
  latestResult: DetectFrameResult | null;
  isScanning: boolean;
  scanError: string | null;
  onAnalyzeFrame: (payload: {
    imageBase64: string;
    frameWidth: number;
    frameHeight: number;
    timestampSec: number;
  }) => Promise<void>;
}

function colorForClass(label: string, inRoi: boolean): string {
  if (inRoi) return "#F59E0B";
  const normalized = label.toLowerCase();
  if (normalized === "person") return "#22C55E";
  if (
    normalized === "car" ||
    normalized === "truck" ||
    normalized === "bus" ||
    normalized === "bicycle" ||
    normalized === "motorcycle"
  ) {
    return "#FF5A1F";
  }
  return "#38BDF8";
}

interface PillRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

function rectsOverlap(a: PillRect, b: PillRect): boolean {
  return (
    a.x < b.x + b.w + 2 &&
    a.x + a.w + 2 > b.x &&
    a.y < b.y + b.h + 2 &&
    a.y + a.h + 2 > b.y
  );
}

function drawReticleBox(
  ctx: CanvasRenderingContext2D,
  det: DetectionItem,
  width: number,
  height: number,
  placedPills: PillRect[],
) {
  const x = det.box.xmin * width;
  const y = det.box.ymin * height;
  const w = Math.max(8, (det.box.xmax - det.box.xmin) * width);
  const h = Math.max(8, (det.box.ymax - det.box.ymin) * height);
  const color = colorForClass(det.label, det.inRoiZone);

  // Subtle bounding outline
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.5;
  ctx.globalAlpha = 0.72;
  ctx.strokeRect(x, y, w, h);

  // Corner optical brackets
  const corner = Math.min(14, w * 0.28, h * 0.28);
  ctx.globalAlpha = 1;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  // Top-left
  ctx.moveTo(x, y + corner);
  ctx.lineTo(x, y);
  ctx.lineTo(x + corner, y);
  // Top-right
  ctx.moveTo(x + w - corner, y);
  ctx.lineTo(x + w, y);
  ctx.lineTo(x + w, y + corner);
  // Bottom-right
  ctx.moveTo(x + w, y + h - corner);
  ctx.lineTo(x + w, y + h);
  ctx.lineTo(x + w - corner, y + h);
  // Bottom-left
  ctx.moveTo(x + corner, y + h);
  ctx.lineTo(x, y + h);
  ctx.lineTo(x, y + h - corner);
  ctx.stroke();

  // Label pill with collision avoidance
  const tagText = `${det.label} ${det.score.toFixed(2)} ${det.trackId}`;
  ctx.font = '600 11px "JetBrains Mono", ui-monospace, monospace';
  const metrics = ctx.measureText(tagText);
  const padX = 6;
  const pillH = 20;
  const pillW = metrics.width + padX * 2;
  const pillX = Math.max(4, Math.min(width - pillW - 4, x));
  let pillY = y >= pillH + 4 ? y - pillH - 2 : y + 4;

  for (let attempt = 0; attempt < 5; attempt++) {
    const candidate: PillRect = { x: pillX, y: pillY, w: pillW, h: pillH };
    if (!placedPills.some((p) => rectsOverlap(p, candidate))) {
      break;
    }
    pillY = Math.min(height - pillH - 4, pillY + pillH + 3);
  }
  placedPills.push({ x: pillX, y: pillY, w: pillW, h: pillH });

  ctx.fillStyle = color;
  ctx.fillRect(pillX, pillY, pillW, pillH);

  ctx.fillStyle = "#0B0D10";
  ctx.textBaseline = "middle";
  ctx.fillText(tagText, pillX + padX, pillY + pillH / 2 + 0.5);
}

export function LiveViewport({
  feed,
  roiEnabled,
  roiZone,
  scanIntervalMs,
  autoScan,
  onToggleAutoScan,
  latestResult,
  isScanning,
  scanError,
  onAnalyzeFrame,
}: LiveViewportProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const overlayRef = useRef<HTMLCanvasElement | null>(null);
  const captureRef = useRef<HTMLCanvasElement | null>(null);
  const [isPlaying, setIsPlaying] = useState(true);
  const [isMuted, setIsMuted] = useState(true);
  const [videoReady, setVideoReady] = useState(false);
  const [videoError, setVideoError] = useState<string | null>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const initialScannedFeedRef = useRef<string | null>(null);

  const captureAndAnalyze = useCallback(async () => {
    const video = videoRef.current;
    if (!video || video.readyState < 2 || video.videoWidth === 0) return;

    const maxWidth = 640;
    const scale = Math.min(1, maxWidth / video.videoWidth);
    const frameWidth = Math.max(64, Math.round(video.videoWidth * scale));
    const frameHeight = Math.max(64, Math.round(video.videoHeight * scale));

    if (!captureRef.current) {
      captureRef.current = document.createElement("canvas");
    }
    const canvas = captureRef.current;
    canvas.width = frameWidth;
    canvas.height = frameHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.drawImage(video, 0, 0, frameWidth, frameHeight);
    let imageBase64: string;
    try {
      imageBase64 = canvas.toDataURL("image/jpeg", 0.72);
    } catch {
      return;
    }

    await onAnalyzeFrame({
      imageBase64,
      frameWidth,
      frameHeight,
      timestampSec: video.currentTime,
    });
  }, [onAnalyzeFrame]);

  // Sync ready state if SSR video already loaded before React hydration
  useEffect(() => {
    const video = videoRef.current;
    if (video && video.readyState >= 2) {
      setVideoReady(true);
      setVideoError(null);
    } else {
      setVideoReady(false);
      setVideoError(null);
      setCurrentTime(0);
    }
    initialScannedFeedRef.current = null;
  }, [feed.id]);

  // Trigger an initial real inference once the video loads its first frame
  useEffect(() => {
    if (!videoReady || initialScannedFeedRef.current === feed.id) return;
    initialScannedFeedRef.current = feed.id;
    const timer = window.setTimeout(() => {
      void captureAndAnalyze();
    }, 350);
    return () => window.clearTimeout(timer);
  }, [videoReady, feed.id, captureAndAnalyze]);

  // Automatic periodic scan timer
  useEffect(() => {
    if (!autoScan || !scanIntervalMs || !videoReady) return;
    const timer = window.setInterval(() => {
      if (!isScanning) {
        void captureAndAnalyze();
      }
    }, scanIntervalMs);
    return () => window.clearInterval(timer);
  }, [autoScan, scanIntervalMs, videoReady, isScanning, captureAndAnalyze]);

  // Render YOLO boxes + ROI perimeter on canvas overlay
  useEffect(() => {
    const canvas = overlayRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const targetW = Math.max(1, Math.round(rect.width * dpr));
    const targetH = Math.max(1, Math.round(rect.height * dpr));

    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, rect.width, rect.height);

    // Subtle viewfinder alignment hairlines
    ctx.strokeStyle = "rgba(244, 246, 248, 0.14)";
    ctx.lineWidth = 1;
    const midX = rect.width / 2;
    const midY = rect.height / 2;
    ctx.beginPath();
    ctx.moveTo(midX - 10, midY);
    ctx.lineTo(midX + 10, midY);
    ctx.moveTo(midX, midY - 10);
    ctx.lineTo(midX, midY + 10);
    ctx.stroke();

    // ROI Safety Zone polygon
    if (roiEnabled) {
      const rx = roiZone.xmin * rect.width;
      const ry = roiZone.ymin * rect.height;
      const rw = (roiZone.xmax - roiZone.xmin) * rect.width;
      const rh = (roiZone.ymax - roiZone.ymin) * rect.height;
      const hasIntrusion = (latestResult?.roiIntrusionCount ?? 0) > 0;

      ctx.save();
      ctx.setLineDash([6, 4]);
      ctx.strokeStyle = hasIntrusion
        ? "rgba(245, 158, 11, 0.92)"
        : "rgba(56, 189, 248, 0.55)";
      ctx.lineWidth = hasIntrusion ? 2 : 1.5;
      ctx.fillStyle = hasIntrusion
        ? "rgba(245, 158, 11, 0.08)"
        : "rgba(56, 189, 248, 0.04)";
      ctx.fillRect(rx, ry, rw, rh);
      ctx.strokeRect(rx, ry, rw, rh);
      ctx.restore();

      const roiLabelText = hasIntrusion
        ? `${roiZone.label} (${latestResult?.roiIntrusionCount} inside)`
        : roiZone.label;
      ctx.font = '600 10px "JetBrains Mono", ui-monospace, monospace';
      const labelW = ctx.measureText(roiLabelText).width + 12;
      ctx.fillStyle = "rgba(11, 13, 16, 0.86)";
      ctx.fillRect(rx + 6, ry + 6, labelW, 18);
      ctx.fillStyle = hasIntrusion ? "#F59E0B" : "#38BDF8";
      ctx.textBaseline = "middle";
      ctx.fillText(roiLabelText, rx + 12, ry + 15);
    }

    // Draw detections matching active feed
    if (latestResult && latestResult.feedId === feed.id) {
      const placedPills: PillRect[] = [];
      for (const det of latestResult.detections) {
        drawReticleBox(ctx, det, rect.width, rect.height, placedPills);
      }
    }
  }, [latestResult, feed.id, roiEnabled, roiZone, currentTime]);

  const togglePlayback = () => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      void video.play();
      setIsPlaying(true);
    } else {
      video.pause();
      setIsPlaying(false);
    }
  };

  const toggleMute = () => {
    const video = videoRef.current;
    if (!video) return;
    video.muted = !video.muted;
    setIsMuted(video.muted);
  };

  const activeDetections =
    latestResult && latestResult.feedId === feed.id
      ? latestResult.detections
      : [];

  return (
    <section className="console-panel overflow-hidden">
      {/* Top Viewport Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-hairline px-4 py-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="text-base font-semibold text-ink">{feed.name}</h2>
            <span className="rounded bg-elevated px-2 py-0.5 font-mono text-xs text-ink-secondary border border-hairline">
              {feed.location}
            </span>
            <span className="rounded bg-elevated px-2 py-0.5 font-mono text-xs text-ink-muted border border-hairline">
              {feed.resolution}
            </span>
          </div>
          <p className="mt-1 truncate font-mono text-xs text-ink-muted">
            Ingest: {feed.rtspIngestUri}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={togglePlayback}
            className="console-btn console-btn-secondary"
            aria-label={isPlaying ? "Pause video feed" : "Play video feed"}
          >
            {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
            <span>{isPlaying ? "Pause" : "Play"}</span>
          </button>

          <button
            type="button"
            onClick={toggleMute}
            className="console-btn console-btn-secondary"
            aria-label={isMuted ? "Unmute feed audio" : "Mute feed audio"}
          >
            {isMuted ? (
              <VolumeX className="h-4 w-4" />
            ) : (
              <Volume2 className="h-4 w-4" />
            )}
          </button>

          <button
            type="button"
            onClick={onToggleAutoScan}
            className={`console-btn ${
              autoScan ? "console-btn-secondary border-live/50 text-live" : "console-btn-secondary"
            }`}
          >
            <Radio className="h-4 w-4" />
            <span>{autoScan ? "Auto-scan on" : "Auto-scan off"}</span>
          </button>

          <button
            type="button"
            disabled={!videoReady || isScanning}
            onClick={() => void captureAndAnalyze()}
            className="console-btn console-btn-primary"
          >
            <Scan className="h-4 w-4" />
            <span>{isScanning ? "Scanning..." : "Analyze frame"}</span>
          </button>
        </div>
      </div>

      {/* Video + Canvas Optical Stage */}
      <div className="relative aspect-video w-full bg-canvas">
        <video
          key={feed.id}
          ref={videoRef}
          src={feed.playbackUrl}
          crossOrigin="anonymous"
          playsInline
          muted={isMuted}
          loop
          autoPlay
          onLoadedData={() => {
            setVideoReady(true);
            setVideoError(null);
          }}
          onCanPlay={() => {
            setVideoReady(true);
            setVideoError(null);
          }}
          onTimeUpdate={(e) => {
            if (!videoReady && e.currentTarget.readyState >= 2) {
              setVideoReady(true);
            }
            setCurrentTime(e.currentTarget.currentTime);
          }}
          onPlay={() => setIsPlaying(true)}
          onPause={() => setIsPlaying(false)}
          onError={() =>
            setVideoError(
              "Unable to decode stream from this URL. Verify HTTPS CORS or switch to an Intel IoT DevKit reference feed.",
            )
          }
          className="h-full w-full object-contain"
        />

        <canvas
          ref={overlayRef}
          aria-label="YOLO bounding box detection overlay"
          className="pointer-events-none absolute inset-0 h-full w-full"
        />

        {/* Top-left lightweight optical readout */}
        <div className="pointer-events-none absolute left-3 top-3 flex flex-wrap items-center gap-2 font-mono text-xs">
          <span className="rounded bg-canvas/85 px-2 py-1 text-ink border border-hairline tabular-nums">
            t={currentTime.toFixed(1)}s
          </span>
          {latestResult && latestResult.feedId === feed.id ? (
            <>
              <span className="rounded bg-canvas/85 px-2 py-1 text-live border border-hairline tabular-nums">
                {activeDetections.length} objects
              </span>
              <span className="rounded bg-canvas/85 px-2 py-1 text-sky border border-hairline tabular-nums">
                {Math.round(latestResult.totalMs)} ms
              </span>
            </>
          ) : null}
          {latestResult &&
          latestResult.feedId === feed.id &&
          latestResult.roiIntrusionCount > 0 ? (
            <span className="inline-flex items-center gap-1 rounded bg-canvas/90 px-2 py-1 text-warn border border-warn/60 tabular-nums">
              <ShieldAlert className="h-3.5 w-3.5" />
              ROI alert ({latestResult.roiIntrusionCount})
            </span>
          ) : null}
        </div>

        {/* Loading or Error State */}
        {!videoReady && !videoError ? (
          <div className="absolute inset-0 flex items-center justify-center bg-canvas/75">
            <div className="rounded-lg border border-hairline bg-panel px-4 py-3 font-mono text-xs text-ink-secondary">
              Buffering Intel IoT DevKit stream via Worker Range proxy...
            </div>
          </div>
        ) : null}

        {videoError ? (
          <div className="absolute inset-0 flex items-center justify-center bg-canvas/85 p-6">
            <div className="max-w-md rounded-lg border border-danger/50 bg-panel p-4 text-sm text-ink">
              <div className="flex items-center gap-2 font-medium text-danger">
                <AlertTriangle className="h-4 w-4" />
                <span>Stream playback error</span>
              </div>
              <p className="mt-2 text-ink-secondary">{videoError}</p>
            </div>
          </div>
        ) : null}
      </div>

      {/* Bottom Telemetry & Warning Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-hairline bg-input px-4 py-2.5 text-xs">
        <div className="flex flex-wrap items-center gap-4 font-mono text-ink-secondary tabular-nums">
          <span className="inline-flex items-center gap-1.5">
            <Crosshair className="h-3.5 w-3.5 text-signal" />
            Engine:{" "}
            <strong className="font-medium text-ink">
              {latestResult?.modelLabel ?? "Cloudflare Workers AI (DETR-ResNet-50 + YOLO NMS)"}
            </strong>
          </span>
          {latestResult && latestResult.feedId === feed.id ? (
            <>
              <span>Inference {Math.round(latestResult.inferenceMs)} ms</span>
              <span>NMS suppressed {latestResult.suppressedByNms}</span>
              <span>
                Mean conf {(latestResult.averageConfidence * 100).toFixed(1)}%
              </span>
            </>
          ) : (
            <span className="text-ink-muted">Awaiting first edge inference frame</span>
          )}
        </div>

        <span className="font-mono text-ink-muted">
          Source: {feed.protocol === "intel-sample-mp4" ? "Intel IoT DevKit proxy" : feed.protocol}
        </span>
      </div>

      {scanError || latestResult?.warning ? (
        <div className="flex items-start gap-2 border-t border-warn/30 bg-elevated px-4 py-2.5 text-xs text-warn">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{scanError ?? latestResult?.warning}</span>
        </div>
      ) : null}
    </section>
  );
}
