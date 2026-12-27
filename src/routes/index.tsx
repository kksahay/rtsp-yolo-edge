import { useCallback, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Cpu, ExternalLink, Radio } from "lucide-react";
import type {
  DetectFrameResult,
  KpiDashboardSnapshot,
  RegisterCustomFeedInput,
  RoiZone,
  VideoFeed,
} from "~/contracts/vision";
import {
  detectFrameFn,
  getKpiTelemetryFn,
  listFeedsFn,
  probeIntelFeedFn,
  registerCustomFeedFn,
  resetTelemetryFn,
} from "~/server/functions";
import { DetectionControls } from "~/components/DetectionControls";
import { FeedSidebar } from "~/components/FeedSidebar";
import { KpiAnalyticsPanel } from "~/components/KpiAnalyticsPanel";
import { LiveViewport } from "~/components/LiveViewport";
import { RtspBridgeModal } from "~/components/RtspBridgeModal";

const DEFAULT_ROI_ZONE: RoiZone = {
  id: "roi-primary",
  label: "Safety perimeter zone",
  xmin: 0.18,
  ymin: 0.22,
  xmax: 0.82,
  ymax: 0.86,
};

export const Route = createFileRoute("/")({
  loader: async () => {
    const [catalog, initialKpi] = await Promise.all([
      listFeedsFn(),
      getKpiTelemetryFn(),
    ]);
    return { catalog, initialKpi };
  },
  component: EdgeVisionConsole,
});

function EdgeVisionConsole() {
  const { catalog, initialKpi } = Route.useLoaderData();

  const [feeds, setFeeds] = useState<VideoFeed[]>(catalog.feeds);
  const [activeFeedId, setActiveFeedId] = useState<string>(
    catalog.feeds[0]?.id ?? "intel-person-bicycle-car",
  );
  const [kpi, setKpi] = useState<KpiDashboardSnapshot>(initialKpi);
  const [latestResult, setLatestResult] = useState<DetectFrameResult | null>(
    null,
  );
  const [isScanning, setIsScanning] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [isResetting, setIsResetting] = useState(false);
  const [rtspModalOpen, setRtspModalOpen] = useState(false);

  // Detection parameters
  const [confidenceThreshold, setConfidenceThreshold] = useState(0.35);
  const [iouThreshold, setIouThreshold] = useState(0.45);
  const [scanIntervalMs, setScanIntervalMs] = useState<number | null>(2500);
  const [autoScan, setAutoScan] = useState(true);
  const [enabledClasses, setEnabledClasses] = useState<string[]>([]);
  const [roiEnabled, setRoiEnabled] = useState(true);

  const runDetect = useServerFn(detectFrameFn);
  const fetchKpi = useServerFn(getKpiTelemetryFn);
  const runProbe = useServerFn(probeIntelFeedFn);
  const runRegister = useServerFn(registerCustomFeedFn);
  const runReset = useServerFn(resetTelemetryFn);

  const activeFeed =
    feeds.find((f) => f.id === activeFeedId) ?? feeds[0];

  const handleAnalyzeFrame = useCallback(
    async (frame: {
      imageBase64: string;
      frameWidth: number;
      frameHeight: number;
      timestampSec: number;
    }) => {
      if (!activeFeed) return;
      setIsScanning(true);
      setScanError(null);
      try {
        const result = await runDetect({
          data: {
            feedId: activeFeed.id,
            imageBase64: frame.imageBase64,
            frameWidth: frame.frameWidth,
            frameHeight: frame.frameHeight,
            timestampSec: frame.timestampSec,
            confidenceThreshold,
            iouThreshold,
            enabledClasses:
              enabledClasses.length > 0 ? enabledClasses : undefined,
            roiZone: roiEnabled ? DEFAULT_ROI_ZONE : undefined,
          },
        });
        setLatestResult(result);
        const updatedKpi = await fetchKpi({ data: {} });
        setKpi(updatedKpi);
      } catch (err) {
        setScanError(
          err instanceof Error ? err.message : "Edge inference request failed",
        );
      } finally {
        setIsScanning(false);
      }
    },
    [
      activeFeed,
      confidenceThreshold,
      iouThreshold,
      enabledClasses,
      roiEnabled,
      runDetect,
      fetchKpi,
    ],
  );

  const handleProbeFeed = useCallback(
    async (feedId: string) => {
      return runProbe({ data: { feedId } });
    },
    [runProbe],
  );

  const handleRegisterCustomFeed = useCallback(
    async (input: RegisterCustomFeedInput) => {
      const created = await runRegister({ data: input });
      setFeeds((prev) => [...prev, created]);
      setActiveFeedId(created.id);
      return created;
    },
    [runRegister],
  );

  const handleResetTelemetry = useCallback(async () => {
    setIsResetting(true);
    try {
      const fresh = await runReset({ data: {} });
      setKpi(fresh);
      setLatestResult(null);
    } finally {
      setIsResetting(false);
    }
  }, [runReset]);

  const handleToggleClass = (label: string) => {
    setEnabledClasses((prev) =>
      prev.includes(label) ? prev.filter((c) => c !== label) : [...prev, label],
    );
  };

  return (
    <div className="min-h-screen bg-canvas optical-grid-bg">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 border-b border-hairline bg-canvas/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <img
              src="/favicon.svg"
              alt="RTSP YOLO Edge reticle mark"
              width={32}
              height={32}
              className="h-8 w-8 rounded-md"
            />
            <div>
              <h1 className="text-base font-semibold leading-tight text-ink">
                RTSP YOLO Edge
              </h1>
              <p className="text-xs text-ink-muted">
                Cloudflare Workers AI object detection &amp; live KPI telemetry
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <span className="inline-flex items-center gap-1.5 rounded-md border border-hairline bg-panel px-2.5 py-1.5 font-mono text-xs text-ink-secondary">
              <Cpu className="h-3.5 w-3.5 text-signal" />
              <span>
                {catalog.workersAiBound ? "Workers AI bound" : "Local edge runtime"}
              </span>
            </span>

            <a
              href={catalog.referenceRepoUrl}
              target="_blank"
              rel="noreferrer"
              className="console-btn console-btn-secondary text-xs"
            >
              <span>Intel sample videos</span>
              <ExternalLink className="h-3.5 w-3.5" />
            </a>

            <button
              type="button"
              onClick={() => setRtspModalOpen(true)}
              className="console-btn console-btn-primary text-xs"
            >
              <Radio className="h-3.5 w-3.5" />
              <span>Connect RTSP bridge</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Workspace */}
      <main className="mx-auto max-w-[1440px] space-y-6 px-4 py-6 sm:px-6">
        {/* Primary Optical Console + Feed Directory */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
          <div className="min-w-0 space-y-6">
            {activeFeed ? (
              <LiveViewport
                feed={activeFeed}
                confidenceThreshold={confidenceThreshold}
                iouThreshold={iouThreshold}
                enabledClasses={enabledClasses}
                roiEnabled={roiEnabled}
                roiZone={DEFAULT_ROI_ZONE}
                scanIntervalMs={scanIntervalMs}
                autoScan={autoScan}
                onToggleAutoScan={() => setAutoScan((v) => !v)}
                latestResult={latestResult}
                isScanning={isScanning}
                scanError={scanError}
                onAnalyzeFrame={handleAnalyzeFrame}
              />
            ) : null}

            <DetectionControls
              confidenceThreshold={confidenceThreshold}
              onConfidenceChange={setConfidenceThreshold}
              iouThreshold={iouThreshold}
              onIouChange={setIouThreshold}
              scanIntervalMs={scanIntervalMs}
              onScanIntervalChange={(val) => {
                setScanIntervalMs(val);
                if (val === null) setAutoScan(false);
                else setAutoScan(true);
              }}
              enabledClasses={enabledClasses}
              onToggleClass={handleToggleClass}
              onClearClasses={() => setEnabledClasses([])}
              roiEnabled={roiEnabled}
              onToggleRoi={() => setRoiEnabled((v) => !v)}
              onResetTelemetry={handleResetTelemetry}
              isResetting={isResetting}
            />
          </div>

          <div className="min-w-0">
            <FeedSidebar
              feeds={feeds}
              activeFeedId={activeFeedId}
              onSelectFeed={(id) => {
                setActiveFeedId(id);
                setLatestResult(null);
              }}
              onProbeFeed={handleProbeFeed}
              onOpenRtspModal={() => setRtspModalOpen(true)}
            />
          </div>
        </div>

        {/* KPI Charts, Metrics & Event Log */}
        <KpiAnalyticsPanel kpi={kpi} />
      </main>

      {/* Footer */}
      <footer className="mt-10 border-t border-hairline bg-panel/60">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 py-4 text-xs text-ink-muted sm:px-6">
          <span>
            Built with TanStack Start &amp; Cloudflare Workers AI (DETR-ResNet-50 +
            YOLO NMS).
          </span>
          <a
            href={catalog.referenceRepoUrl}
            target="_blank"
            rel="noreferrer"
            className="text-ink-secondary underline-offset-4 hover:text-ink hover:underline"
          >
            Reference video dataset: intel-iot-devkit/sample-videos
          </a>
        </div>
      </footer>

      <RtspBridgeModal
        open={rtspModalOpen}
        rtspBridgeNote={catalog.rtspBridgeNote}
        onClose={() => setRtspModalOpen(false)}
        onRegister={handleRegisterCustomFeed}
      />
    </div>
  );
}
